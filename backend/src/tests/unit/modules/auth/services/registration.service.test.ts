import { describe, expect, it, beforeEach, vi } from 'vitest';
import { Prisma, type PrismaClient } from '../../../../../generated/prisma/client.js';
import { type SecurityServices } from '../../../../../shared/security/security-services.js';
import { type RegisterInput } from '../../../../../modules/auth/schemas/auth.schema.js';
import { RegistrationService, RegistrationError } from '../../../../../modules/auth/services/registration.service.js';
import { hashPassword } from '../../../../../modules/auth/services/password.service.js';
import { type EmailVerificationMailService } from '../../../../../modules/auth/services/email-verification-mail.service.js';
import { hashEmailVerificationToken } from '../../../../../modules/auth/services/email-verification-token.service.js';

// Mock password hashing to avoid expensive cryptographic operations
vi.mock('../../../../../modules/auth/services/password.service.js', () => ({
    hashPassword: vi.fn()
}));

describe('RegistrationService', () => {

    const institutionId = '550e8400-e29b-41d4-a716-446655440000';

    const validInput: RegisterInput = {
        username: 'student_01',
        email: 'student@example.com',
        password: 'a-valid-password-123',
        institutionId,
        registrationIntent: 'STUDENT',
        academicIdentifier: 'UO123456',
        locale: 'es'
    };

    // Simulated cryptographic data
    const wrappedKey = {
        keyId: 'kek-1',
        encryptedKey: Buffer.from('wrapped-key')
    };

    const emailEnc = Buffer.from('encrypted-email');
    const academicIdentifierEnc = Buffer.from('encrypted-academic-identifier');

    const emailIndex = {
        keyId: 'hmac-1',
        index: Buffer.alloc(32, 1)
    };

    const academicIdentifierIndex = {
        keyId: 'hmac-1',
        index: Buffer.alloc(32, 2)
    };

    const passwordHash = 'mock-password-hash';

    // Mock database operations
    const findInstitution = vi.fn();
    const createUser = vi.fn();

    const prisma = {
        institution: { findUnique: findInstitution },
        user: { create: createUser }
    } as unknown as PrismaClient;

    // Mock cryptographic services
    const createUserKey = vi.fn();
    const encryptField = vi.fn();
    const generateEmailIndex = vi.fn();
    const generateAcademicIdentifierIndex = vi.fn();

    const security = {
        envelopeEncryption: {
            createUserKey,
            encryptField
        },
        blindIndex: {
            generateEmailIndex,
            generateAcademicIdentifierIndex
        }
    } as unknown as SecurityServices;

    // Mock email verification delivery
    const verificationMail = {
        sendVerificationEmail: vi.fn<EmailVerificationMailService['sendVerificationEmail']>()
    };

    let service: RegistrationService;

    beforeEach(() => {
        vi.resetAllMocks();

        findInstitution.mockResolvedValue({ id: institutionId });
        createUserKey.mockResolvedValue(wrappedKey);
        verificationMail.sendVerificationEmail.mockResolvedValue(undefined);

        encryptField.mockImplementation(async (_userId: string, field: string) => {
            if (field === 'email') {
                return emailEnc;
            }

            if (field === 'academicIdentifier') {
                return academicIdentifierEnc;
            }

            throw new Error('Unsupported encrypted field');
        });

        generateEmailIndex.mockResolvedValue(emailIndex);
        generateAcademicIdentifierIndex.mockResolvedValue(academicIdentifierIndex);
        vi.mocked(hashPassword).mockResolvedValue(passwordHash);

        // Simulate the selected fields returned by Prisma
        createUser.mockImplementation(async ({ data }: Prisma.UserCreateArgs) => ({
            id: data.id,
            username: data.username,
            status: data.status,
            locale: data.locale,
            institutionId
        }));

        service = new RegistrationService(prisma, security, verificationMail);
    });

    describe('Successful registration', () => {

        it('should register a new student and return only the selected fields', async () => {
            const result = await service.register(validInput);

            expect(result).toEqual({
                id: expect.any(String),
                username: validInput.username,
                status: 'PENDING_VERIFICATION',
                locale: validInput.locale,
                institutionId
            });
        });

        it('should generate a valid UUID for each new user', async () => {
            const first = await service.register(validInput);
            const second = await service.register(validInput);

            const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

            expect(first.id).toMatch(uuidPattern);
            expect(second.id).toMatch(uuidPattern);
            expect(first.id).not.toBe(second.id);
        });

        it('should check institution existence', async () => {
            await service.register(validInput);

            expect(findInstitution).toHaveBeenCalledTimes(1);
            expect(findInstitution).toHaveBeenCalledWith({
                where: { id: institutionId },
                select: { id: true }
            });
        });

        it.each(['es', 'en'] as const)('should preserve locale: %s', async locale => {
            const result = await service.register({ ...validInput, locale });

            expect(result.locale).toBe(locale);
        });

    });

    describe('Cryptographic protection', () => {

        it('should generate a user-specific wrapped encryption key', async () => {
            const result = await service.register(validInput);

            expect(createUserKey).toHaveBeenCalledTimes(1);
            expect(createUserKey).toHaveBeenCalledWith(result.id);
        });

        it('should encrypt personal data using the user-specific key', async () => {
            const result = await service.register(validInput);

            expect(encryptField).toHaveBeenCalledTimes(2);

            expect(encryptField).toHaveBeenNthCalledWith(
                1, result.id, 'email',
                Buffer.from(validInput.email, 'utf8'), wrappedKey
            );

            expect(encryptField).toHaveBeenNthCalledWith(
                2, result.id, 'academicIdentifier',
                Buffer.from(validInput.academicIdentifier!, 'utf8'), wrappedKey
            );
        });

        it('should generate institution-specific blind indexes', async () => {
            await service.register(validInput);

            expect(generateEmailIndex).toHaveBeenCalledTimes(1);
            expect(generateEmailIndex).toHaveBeenCalledWith(
                validInput.email, institutionId
            );

            expect(generateAcademicIdentifierIndex).toHaveBeenCalledTimes(1);
            expect(generateAcademicIdentifierIndex).toHaveBeenCalledWith(
                validInput.academicIdentifier, institutionId
            );
        });

        // Use the canonical institution identifier returned by the database
        it('should use the canonical institution identifier for blind indexes', async () => {
            await service.register({
                ...validInput, institutionId: institutionId.toUpperCase()
            });

            expect(findInstitution).toHaveBeenCalledWith({
                where: { id: institutionId.toUpperCase() },
                select: { id: true }
            });

            expect(generateEmailIndex).toHaveBeenCalledWith(
                validInput.email, institutionId
            );

            expect(generateAcademicIdentifierIndex).toHaveBeenCalledWith(
                validInput.academicIdentifier, institutionId
            );
        });

        it('should hash the password before persistence', async () => {
            await service.register(validInput);

            expect(hashPassword).toHaveBeenCalledTimes(1);
            expect(hashPassword).toHaveBeenCalledWith(validInput.password);
        });

    });

    describe('User persistence', () => {

        // A single nested write creates the user, credentials, initial role and verification token
        it('should persist the protected user data using a nested write', async () => {
            const result = await service.register(validInput);

            expect(createUser).toHaveBeenCalledTimes(1);
            expect(createUser).toHaveBeenCalledWith({
                data: {
                    id: result.id,
                    username: validInput.username,
                    locale: validInput.locale,
                    status: 'PENDING_VERIFICATION',

                    institution: {
                        connect: { id: institutionId }
                    },

                    emailEnc: Uint8Array.from(emailEnc),
                    emailHash: Uint8Array.from(emailIndex.index),
                    emailHashKeyId: emailIndex.keyId,

                    academicIdentifierEnc: Uint8Array.from(academicIdentifierEnc),
                    academicIdentifierHash: Uint8Array.from(academicIdentifierIndex.index),
                    academicIdentifierHashKeyId: academicIdentifierIndex.keyId,

                    wrappedEncryptionKey: Uint8Array.from(wrappedKey.encryptedKey),
                    encryptionKeyId: wrappedKey.keyId,

                    passwordCredential: {
                        create: { passwordHash }
                    },

                    roles: {
                        create: { role: 'STUDENT' }
                    },

                    emailVerificationToken: {
                        create: {
                            tokenHash: expect.any(Uint8Array),
                            createdAt: expect.any(Date),
                            expiresAt: expect.any(Date)
                        }
                    }
                },

                select: {
                    id: true,
                    username: true,
                    status: true,
                    locale: true,
                    institutionId: true
                }
            });
        });

        it('should register a teacher applicant without an academic identifier or roles', async () => {
            await service.register({
                ...validInput, registrationIntent: 'TEACHER_APPLICANT', academicIdentifier: undefined
            });

            expect(encryptField).toHaveBeenCalledTimes(1);
            expect(generateAcademicIdentifierIndex).not.toHaveBeenCalled();

            expect(createUser).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    academicIdentifierEnc: null,
                    academicIdentifierHash: null,
                    academicIdentifierHashKeyId: null,
                    status: 'PENDING_VERIFICATION'
                })
            }));
            expect(createUser).toHaveBeenCalledTimes(1);
            expect(createUser.mock.calls[0]?.[0].data).not.toHaveProperty('roles');

            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledWith(
                validInput.email, expect.any(String), validInput.locale
            );
        });

        it('should not assign any roles to a teacher applicant with an academic identifier', async () => {
            await service.register({
                ...validInput, registrationIntent: 'TEACHER_APPLICANT'
            });

            expect(encryptField).toHaveBeenCalledTimes(2);
            expect(generateAcademicIdentifierIndex).toHaveBeenCalledWith(
                validInput.academicIdentifier, institutionId
            );

            expect(createUser).toHaveBeenCalledTimes(1);
            expect(createUser.mock.calls[0]?.[0].data).not.toHaveProperty('roles');
        });

        // Public registration must never assign privileged roles
        it('should assign the STUDENT role', async () => {
            await service.register(validInput);

            expect(createUser).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    roles: {
                        create: { role: 'STUDENT' }
                    }
                })
            }));
        });

        it('should create an account pending verification', async () => {
            await service.register(validInput);

            expect(createUser).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    status: 'PENDING_VERIFICATION'
                })
            }));
        });

        it('should never persist plaintext personal data or passwords', async () => {
            await service.register(validInput);

            const persistedData = JSON.stringify(createUser.mock.calls[0]?.[0].data);

            expect(persistedData).not.toContain(validInput.email);
            expect(persistedData).not.toContain(validInput.academicIdentifier!);
            expect(persistedData).not.toContain(validInput.password);
        });

    });

    describe('Email verification', () => {

        it.each(['es', 'en'] as const)('should send a verification email in locale: %s', async locale => {
            await service.register({ ...validInput, locale });

            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledTimes(1);
            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledWith(
                validInput.email, expect.any(String), locale
            );
        });

        it('should persist the hash corresponding to the delivered token', async () => {
            await service.register(validInput);

            const token = verificationMail.sendVerificationEmail.mock.calls[0]![1];
            const tokenData = createUser.mock.calls[0]![0].data.emailVerificationToken.create;

            expect(tokenData.tokenHash).toEqual(
                Uint8Array.from(hashEmailVerificationToken(token))
            );
        });

        it('should persist a verification token with a validity of 24 hours', async () => {
            await service.register(validInput);

            const tokenData = createUser.mock.calls[0]![0].data.emailVerificationToken.create;

            expect(tokenData.expiresAt.getTime() - tokenData.createdAt.getTime())
                .toBe(24 * 60 * 60 * 1000);
        });

        it('should never persist or return the plaintext verification token', async () => {
            const result = await service.register(validInput);

            const token = verificationMail.sendVerificationEmail.mock.calls[0]![1];
            const persistedData = JSON.stringify(createUser.mock.calls[0]![0].data);

            expect(persistedData).not.toContain(token);
            expect(JSON.stringify(result)).not.toContain(token);
        });

        it('should not send a verification email if persistence fails', async () => {
            const error = new Error('Database operation failed');

            createUser.mockRejectedValueOnce(error);

            await expect(service.register(validInput)).rejects.toBe(error);

            expect(verificationMail.sendVerificationEmail).not.toHaveBeenCalled();
        });

        it('should preserve successful registration if email delivery fails', async () => {
            const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

            verificationMail.sendVerificationEmail.mockRejectedValueOnce(
                new Error('Example confidential SMTP error')
            );

            try {
                const result = await service.register(validInput);

                expect(result.status).toBe('PENDING_VERIFICATION');
                expect(createUser).toHaveBeenCalledTimes(1);
                expect(verificationMail.sendVerificationEmail).toHaveBeenCalledTimes(1);
                expect(warning).toHaveBeenCalledTimes(1);
                expect(warning).toHaveBeenCalledWith(
                    'Unable to deliver registration verification email.'
                );
            } finally {
                warning.mockRestore();
            }
        });
    });

    describe('Registration errors', () => {

        it('should reject registration if the institution does not exist', async () => {
            findInstitution.mockResolvedValueOnce(null);

            await expect(service.register(validInput))
                .rejects.toThrow(new RegistrationError('INSTITUTION_NOT_FOUND'));

            expect(createUserKey).not.toHaveBeenCalled();
            expect(encryptField).not.toHaveBeenCalled();
            expect(generateEmailIndex).not.toHaveBeenCalled();
            expect(generateAcademicIdentifierIndex).not.toHaveBeenCalled();
            expect(hashPassword).not.toHaveBeenCalled();
            expect(createUser).not.toHaveBeenCalled();
        });

        // Simulate uniqueness conflicts reported by Prisma
        it.each([
            ['username'],
            ['institutionId', 'emailHash'],
            ['institutionId', 'academicIdentifierHash']
        ].map(fields => ({ fields })))(
            'should handle a uniqueness conflict involving $fields', async ({ fields }) => {
                const error = new Prisma.PrismaClientKnownRequestError(
                    'Unique constraint failed', {
                        code: 'P2002',
                        clientVersion: '7.10.1',
                        meta: { target: fields }
                    }
                );

                createUser.mockRejectedValueOnce(error);

                await expect(service.register(validInput))
                    .rejects.toThrow(new RegistrationError('USER_ALREADY_EXISTS'));
            }
        );

        it.each([
            { description: 'institution lookup', mock: findInstitution },
            { description: 'user key generation', mock: createUserKey },
            { description: 'field encryption', mock: encryptField },
            { description: 'email index generation', mock: generateEmailIndex },
            { description: 'academic identifier index generation', mock: generateAcademicIdentifierIndex },
            { description: 'password hashing', mock: vi.mocked(hashPassword) }
        ])('should prevent persistence if $description fails', async ({ mock }) => {
            const error = new Error('Unexpected operation failure');
            mock.mockRejectedValueOnce(error);

            await expect(service.register(validInput)).rejects.toBe(error);

            expect(createUser).not.toHaveBeenCalled();
        });

        it('should propagate unexpected database errors', async () => {
            const error = new Error('Database operation failed');
            createUser.mockRejectedValueOnce(error);

            await expect(service.register(validInput)).rejects.toBe(error);
        });

        it('should propagate Prisma errors unrelated to uniqueness', async () => {
            const error = new Prisma.PrismaClientKnownRequestError(
                'Required record not found', {
                    code: 'P2025',
                    clientVersion: '7.10.1'
                }
            );

            createUser.mockRejectedValueOnce(error);

            await expect(service.register(validInput)).rejects.toBe(error);
        });

    });

});