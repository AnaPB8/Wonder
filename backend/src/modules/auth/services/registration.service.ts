import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import { type SecurityServices } from '../../../shared/security/security-services.js';
import { type RegisterInput } from '../schemas/auth.schema.js';
import { hashPassword } from './password.service.js';
import { generateEmailVerificationToken } from './email-verification-token.service.js';
import { type EmailVerificationMailService } from './email-verification-mail.service.js';

// Expected registration errors
export class RegistrationError extends Error {

    constructor(
        readonly code: 'INSTITUTION_NOT_FOUND' | 'USER_ALREADY_EXISTS'
    ) {
        super(code);
        this.name = 'RegistrationError';
    }
}

export class RegistrationService {

    constructor(
        private readonly prisma: PrismaClient,
        private readonly security: SecurityServices,
        private readonly verificationMail: Pick<EmailVerificationMailService, 'sendVerificationEmail'>
    ) {}

    // Retrieves the institutions available for public registration
    async listInstitutions() {

        return this.prisma.institution.findMany({
            select: {id: true, code: true, name: true},
            orderBy: [
                {name: 'asc'}, {code: 'asc'}
            ]
        });
    }

    // Registers a new user using previously validated input
    async register(input: RegisterInput) {

        const { envelopeEncryption, blindIndex } = this.security;

        // Check institution existence and obtain its canonical identifier
        const institution = await this.prisma.institution.findUnique({
            where: { id: input.institutionId },
            select: { id: true }
        });

        if (!institution) {
            throw new RegistrationError('INSTITUTION_NOT_FOUND');
        }

        // Generate the user identifier before encrypting personal data
        const userId = randomUUID();
        const wrappedKey = await envelopeEncryption.createUserKey(userId);

        // Protect the email address
        const emailEnc = await envelopeEncryption.encryptField(
            userId, 'email', Buffer.from(input.email, 'utf8'), wrappedKey
        );

        const emailIndex = await blindIndex.generateEmailIndex(
            input.email, institution.id
        );

        // Protect the academic identifier when provided
        const academicIdentifierEnc = input.academicIdentifier !== undefined
            ? await envelopeEncryption.encryptField(
                userId, 'academicIdentifier',
                Buffer.from(input.academicIdentifier, 'utf8'), wrappedKey
            )
            : null;

        const academicIdentifierIndex = input.academicIdentifier !== undefined
            ? await blindIndex.generateAcademicIdentifierIndex(
                input.academicIdentifier, institution.id
            )
            : null;

        // Hash the password before accessing the database for persistence
        const passwordHash = await hashPassword(input.password);

        // Generate the initial email verification token
        const { token, tokenHash, createdAt, expiresAt } = generateEmailVerificationToken();

        try {
            // Create the user, credentials, applicable role and verification token atomically
            const user = await this.prisma.user.create({
                data: {
                    id: userId,
                    username: input.username,
                    locale: input.locale,
                    status: 'PENDING_VERIFICATION',

                    institution: {
                        connect: { id: institution.id }
                    },

                    emailEnc: Uint8Array.from(emailEnc),
                    emailHash: Uint8Array.from(emailIndex.index),
                    emailHashKeyId: emailIndex.keyId,

                    academicIdentifierEnc: academicIdentifierEnc
                        ? Uint8Array.from(academicIdentifierEnc) : null,
                    academicIdentifierHash: academicIdentifierIndex
                        ? Uint8Array.from(academicIdentifierIndex.index) : null,
                    academicIdentifierHashKeyId:
                        academicIdentifierIndex?.keyId ?? null,
                    wrappedEncryptionKey: Uint8Array.from(wrappedKey.encryptedKey),
                    encryptionKeyId: wrappedKey.keyId,

                    passwordCredential: {
                        create: { passwordHash }
                    },

                    ...(input.registrationIntent === 'STUDENT' ? {
                        roles: {
                            create: { role: 'STUDENT' as const }
                        }
                    } : {}),

                    // Only the token hash is persisted
                    emailVerificationToken: {
                        create: {
                            tokenHash: Uint8Array.from(tokenHash),
                            createdAt,
                            expiresAt
                        }
                    }
                },

                // Return only the information required by the caller
                select: {
                    id: true,
                    username: true,
                    status: true,
                    locale: true,
                    institutionId: true
                }
            });

            // Send the verification email only after successful persistence
            try {
                await this.verificationMail.sendVerificationEmail(
                    input.email, token, input.locale
                );
            } catch {
                // Preserve the registered account if email delivery fails
                console.warn('Unable to deliver registration verification email.');
            }

            return user;

        } catch (error) {
            // Handle uniqueness conflicts without exposing sensitive data
            if (error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2002') {
                throw new RegistrationError('USER_ALREADY_EXISTS');
            }

            throw error;
        }
    }
}