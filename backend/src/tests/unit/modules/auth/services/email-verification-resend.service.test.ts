import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {type PrismaClient} from '../../../../../generated/prisma/client.js';
import {type EnvelopeEncryption} from '../../../../../shared/security/envelope-encryption.js';
import {EmailVerificationResendService} from '../../../../../modules/auth/services/email-verification-resend.service.js';
import {EmailVerificationError, type EmailVerificationService} from '../../../../../modules/auth/services/email-verification.service.js';
import {type EmailVerificationMailService} from '../../../../../modules/auth/services/email-verification-mail.service.js';
import {verifyPassword} from '../../../../../modules/auth/services/password.service.js';

// Replaces password verification with a mock
vi.mock('../../../../../modules/auth/services/password.service.js', () => ({
    verifyPassword: vi.fn()
}));

// Unit tests for email verification resend orchestration
describe('Email verification resend service', () => {

    // Example data used only for testing
    const username = 'student_01';
    const password = 'ExamplePassword123!';
    const passwordHash = 'example-password-hash';
    const dummyPasswordHash = 'example-dummy-password-hash';
    const email = 'student@example.com';
    const token = Buffer.alloc(32, 1).toString('base64url');

    const user = {
        id: '11111111-1111-4111-8111-111111111111',
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        locale: 'es' as const,
        emailEnc: Uint8Array.from(Buffer.from('encrypted-email')),
        wrappedEncryptionKey: Uint8Array.from(Buffer.from('wrapped-key')),
        encryptionKeyId: 'kek-1',
        passwordCredential: {passwordHash}
    };

    // Mock database operations
    const findUser = vi.fn();

    const prisma = {
        user: {findUnique: findUser}
    } as unknown as PrismaClient;

    // Mock the required service operations
    const envelopeEncryption = {
        decryptField: vi.fn<EnvelopeEncryption['decryptField']>()
    };

    const emailVerification = {
        issueToken: vi.fn<EmailVerificationService['issueToken']>()
    };

    const verificationMail = {
        sendVerificationEmail: vi.fn<EmailVerificationMailService['sendVerificationEmail']>()
    };

    const verifyPasswordMock = vi.mocked(verifyPassword);

    const service = new EmailVerificationResendService(
        prisma, envelopeEncryption, emailVerification, verificationMail, dummyPasswordHash
    );

    let emailBuffer: Buffer;

    beforeEach(() => {
        vi.resetAllMocks();

        emailBuffer = Buffer.from(email, 'utf8');

        findUser.mockResolvedValue(user);
        verifyPasswordMock.mockResolvedValue(true);
        envelopeEncryption.decryptField.mockResolvedValue(emailBuffer);
        emailVerification.issueToken.mockResolvedValue(token);
        verificationMail.sendVerificationEmail.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('Successful resend', () => {

        it.each(['es', 'en'] as const)('should resend the verification email in locale: %s', async locale => {
            findUser.mockResolvedValueOnce({...user, locale});

            await service.resendVerificationEmail(username, password);

            expect(findUser).toHaveBeenCalledTimes(1);
            expect(findUser).toHaveBeenCalledWith({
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

            expect(verifyPasswordMock).toHaveBeenCalledTimes(1);
            expect(verifyPasswordMock).toHaveBeenCalledWith(password, passwordHash);

            expect(envelopeEncryption.decryptField).toHaveBeenCalledTimes(1);
            expect(envelopeEncryption.decryptField).toHaveBeenCalledWith(
                user.id, 'email', Buffer.from(user.emailEnc), {
                    keyId: user.encryptionKeyId,
                    encryptedKey: Buffer.from(user.wrappedEncryptionKey)
                }
            );

            expect(emailVerification.issueToken).toHaveBeenCalledTimes(1);
            expect(emailVerification.issueToken).toHaveBeenCalledWith(user.id, passwordHash);

            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledTimes(1);
            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledWith(email, token, locale);

            expect(emailBuffer).toEqual(Buffer.alloc(emailBuffer.length));
        });
    });

    describe('Account and credential validation', () => {

        const invalidUsers = [
            {description: 'a nonexistent user', record: null},
            {description: 'missing password credentials', record: {...user, passwordCredential: null}},
            {description: 'an active user', record: {...user, status: 'ACTIVE'}},
            {description: 'a suspended user', record: {...user, status: 'SUSPENDED'}},
            {description: 'a deactivated user', record: {...user, status: 'DEACTIVATED'}},
            {description: 'an already verified email', record: {...user, emailVerifiedAt: new Date()}}
        ];

        it.each(invalidUsers)('should silently reject resend requests involving $description', async ({record}) => {
            findUser.mockResolvedValueOnce(record);

            await expect(service.resendVerificationEmail(username, password))
                .resolves.toBeUndefined();

            // Uses the dummy hash when the account or credentials are unavailable
            expect(verifyPasswordMock).toHaveBeenCalledTimes(1);
            expect(verifyPasswordMock).toHaveBeenCalledWith(
                password, record?.passwordCredential?.passwordHash ?? dummyPasswordHash
            );

            expect(envelopeEncryption.decryptField).not.toHaveBeenCalled();
            expect(emailVerification.issueToken).not.toHaveBeenCalled();
            expect(verificationMail.sendVerificationEmail).not.toHaveBeenCalled();
        });

        it('should silently reject resend requests with an incorrect password', async () => {
            verifyPasswordMock.mockResolvedValueOnce(false);

            await expect(service.resendVerificationEmail(username, password))
                .resolves.toBeUndefined();

            expect(verifyPasswordMock).toHaveBeenCalledWith(password, passwordHash);
            expect(envelopeEncryption.decryptField).not.toHaveBeenCalled();
            expect(emailVerification.issueToken).not.toHaveBeenCalled();
            expect(verificationMail.sendVerificationEmail).not.toHaveBeenCalled();
        });
    });

    describe('Token issuance restrictions', () => {

        it('should not send an email when token issuance is unavailable', async () => {
            emailVerification.issueToken.mockRejectedValueOnce(
                new EmailVerificationError('VERIFICATION_NOT_AVAILABLE')
            );

            await expect(service.resendVerificationEmail(username, password))
                .resolves.toBeUndefined();

            expect(emailVerification.issueToken).toHaveBeenCalledTimes(1);
            expect(verificationMail.sendVerificationEmail).not.toHaveBeenCalled();
            expect(emailBuffer).toEqual(Buffer.alloc(emailBuffer.length));
        });
    });

    describe('Unexpected errors', () => {

        const errorCases = [
            {
                description: 'database lookup',
                mock: findUser,
                error: new Error('Database operation failed'),
                shouldIssueToken: false
            },
            {
                description: 'password verification',
                mock: verifyPasswordMock,
                error: new Error('Invalid stored password hash'),
                shouldIssueToken: false
            },
            {
                description: 'email decryption',
                mock: envelopeEncryption.decryptField,
                error: new Error('Unable to decrypt field'),
                shouldIssueToken: false
            },
            {
                description: 'token issuance',
                mock: emailVerification.issueToken,
                error: new Error('Database operation failed'),
                shouldIssueToken: true
            },
            {
                description: 'an unexpected verification error code',
                mock: emailVerification.issueToken,
                error: new EmailVerificationError('INVALID_VERIFICATION_REQUEST'),
                shouldIssueToken: true
            }
        ];

        it.each(errorCases)('should propagate unexpected errors involving $description', async ({
            mock, error, shouldIssueToken
        }) => {
            mock.mockRejectedValueOnce(error);

            await expect(service.resendVerificationEmail(username, password))
                .rejects.toBe(error);

            expect(emailVerification.issueToken).toHaveBeenCalledTimes(shouldIssueToken ? 1 : 0);
            expect(verificationMail.sendVerificationEmail).not.toHaveBeenCalled();
        });
    });

    describe('Delivery failures', () => {

        it('should handle email delivery failures without exposing internal information', async () => {
            const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

            verificationMail.sendVerificationEmail.mockRejectedValueOnce(
                new Error('Example confidential SMTP error')
            );

            await expect(service.resendVerificationEmail(username, password))
                .resolves.toBeUndefined();

            expect(emailVerification.issueToken).toHaveBeenCalledTimes(1);
            expect(verificationMail.sendVerificationEmail).toHaveBeenCalledTimes(1);
            expect(emailBuffer).toEqual(Buffer.alloc(emailBuffer.length));

            expect(warning).toHaveBeenCalledTimes(1);
            expect(warning).toHaveBeenCalledWith('Unable to resend verification email.');
        });
    });
});