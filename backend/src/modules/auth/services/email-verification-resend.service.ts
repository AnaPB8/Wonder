import {type PrismaClient} from '../../../generated/prisma/client.js';
import {type EnvelopeEncryption} from '../../../shared/security/envelope-encryption.js';

import {verifyPassword} from './password.service.js';
import {EmailVerificationError, type EmailVerificationService} from './email-verification.service.js';
import {type EmailVerificationMailService} from './email-verification-mail.service.js';

// Coordinates email verification token replacement and delivery
export class EmailVerificationResendService {

    constructor(
        private readonly prisma: PrismaClient,
        private readonly envelopeEncryption: Pick<EnvelopeEncryption, 'decryptField'>,
        private readonly emailVerification: Pick<EmailVerificationService, 'issueToken'>,
        private readonly verificationMail: Pick<EmailVerificationMailService, 'sendVerificationEmail'>,
        private readonly dummyPasswordHash: string
    ) {}

    // Processes a resend request using previously validated input
    async resendVerificationEmail(username: string, password: string): Promise<void> {

        const user = await this.prisma.user.findUnique({
            where: {username},
            select: {
                id: true,
                status: true,
                emailVerifiedAt: true,
                locale: true,
                emailEnc: true,
                wrappedEncryptionKey: true,
                encryptionKeyId: true,
                passwordCredential: {
                    select: {passwordHash: true}
                }
            }
        });

        const passwordHash = user?.passwordCredential?.passwordHash;

        // Performs password verification even when credentials are unavailable
        const validPassword = await verifyPassword(
            password, passwordHash ?? this.dummyPasswordHash
        );

        // Silently rejects requests involving invalid credentials or ineligible accounts
        if (!user
            || !passwordHash
            || !validPassword
            || user.status !== 'PENDING_VERIFICATION'
            || user.emailVerifiedAt !== null) {
            return;
        }

        // Reconstructs the wrapped user-specific encryption key
        const wrappedKey = {
            keyId: user.encryptionKeyId,
            encryptedKey: Buffer.from(user.wrappedEncryptionKey)
        };

        // Recovers the email address before replacing the verification token
        const emailBuffer = await this.envelopeEncryption.decryptField(
            user.id, 'email', Buffer.from(user.emailEnc), wrappedKey
        );

        let email: string;

        try {
            email = emailBuffer.toString('utf8');
        } finally {
            // Best-effort clearing of the plaintext email buffer
            emailBuffer.fill(0);
        }

        let token: string;

        try {
            // Rechecks the account state, credentials and resend cooldown
            token = await this.emailVerification.issueToken(user.id, passwordHash);
        } catch (error) {
            if (error instanceof EmailVerificationError
                && error.code === 'VERIFICATION_NOT_AVAILABLE') {
                return;
            }

            throw error;
        }

        // Sends the new verification token only after successful persistence
        try {
            await this.verificationMail.sendVerificationEmail(email, token, user.locale);
        } catch {
            // Preserves the account and avoids exposing email delivery details
            console.warn('Unable to resend verification email.');
        }
    }
}