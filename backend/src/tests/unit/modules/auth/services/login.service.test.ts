import {describe, it, expect, vi, beforeEach} from 'vitest';

import {type PrismaClient} from '../../../../../generated/prisma/client.js';
import {LoginService} from '../../../../../modules/auth/services/login.service.js';
import {verifyPassword} from '../../../../../modules/auth/services/password.service.js';
import {
    SessionUnavailableError,
    type SessionService,
    type CreatedSession
} from '../../../../../modules/auth/services/session.service.js';

// Replaces password verification with a mock
vi.mock('../../../../../modules/auth/services/password.service.js', () => ({
    verifyPassword: vi.fn()
}));

// Unit tests for user authentication
describe('Login service', () => {

    // Example credentials and identifiers used only for testing
    const input = {
        username: 'wonder_user',
        password: 'ExamplePassword123!'
    };

    const userId = '11111111-1111-4111-8111-111111111111';
    const institutionId = '22222222-2222-4222-8222-222222222222';

    const passwordHash = 'example-password-hash';
    const dummyPasswordHash = 'example-dummy-password-hash';

    const activeUser = {
        id: userId,
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-12-25T12:00:00.000Z'),
        passwordCredential: {passwordHash}
    };

    const pendingUser = {
        ...activeUser,
        status: 'PENDING_VERIFICATION'
    };

    const unverifiedUser = {
        ...pendingUser,
        emailVerifiedAt: null
    };

    const createdSession: CreatedSession = {
        token: Buffer.alloc(32, 1).toString('base64url'),
        expiresAt: new Date('2026-12-26T20:00:00.000Z'),
        user: {
            userId,
            username: input.username,
            institutionId,
            locale: 'es',
            roles: ['STUDENT']
        }
    };

    const invalidCredentials = {
        name: 'LoginError',
        code: 'INVALID_CREDENTIALS'
    };

    // Simulates database access and session creation
    const prisma = {
        user: {
            findUnique: vi.fn()
        }
    };

    const sessionService = {
        createSession: vi.fn<SessionService['createSession']>()
    };

    const service = new LoginService(
        prisma as unknown as PrismaClient,
        sessionService,
        dummyPasswordHash
    );

    const verifyPasswordMock = vi.mocked(verifyPassword);

    beforeEach(() => {
        vi.resetAllMocks();

        prisma.user.findUnique.mockResolvedValue(activeUser);
        verifyPasswordMock.mockResolvedValue(true);
        sessionService.createSession.mockResolvedValue(createdSession);
    });

    describe('Successful authentication', () => {

        it('should authenticate an active account with a verified email', async () => {
            await expect(service.login(input)).resolves.toEqual(createdSession);

            expect(prisma.user.findUnique).toHaveBeenCalledWith({
                where: {username: input.username},
                select: {
                    id: true,
                    status: true,
                    emailVerifiedAt: true,
                    passwordCredential: {
                        select: {passwordHash: true}
                    }
                }
            });

            expect(verifyPasswordMock).toHaveBeenCalledTimes(1);
            expect(verifyPasswordMock).toHaveBeenCalledWith(input.password, passwordHash);

            expect(sessionService.createSession).toHaveBeenCalledTimes(1);
            expect(sessionService.createSession).toHaveBeenCalledWith(userId, passwordHash);
        });
    });

    describe('Invalid credentials', () => {

        const invalidUsers = [
            {
                description: 'a nonexistent account',
                user: null,
                validPassword: true,
                expectedHash: dummyPasswordHash
            },
            {
                description: 'an account without credentials',
                user: {...activeUser, passwordCredential: null},
                validPassword: true,
                expectedHash: dummyPasswordHash
            },
            {
                description: 'an incorrect password',
                user: activeUser,
                validPassword: false,
                expectedHash: passwordHash
            },
            {
                description: 'an unverified account with an incorrect password',
                user: unverifiedUser,
                validPassword: false,
                expectedHash: passwordHash
            }
        ];

        it.each(invalidUsers)('should reject $description', async ({
            user, validPassword, expectedHash
        }) => {
            prisma.user.findUnique.mockResolvedValueOnce(user);
            verifyPasswordMock.mockResolvedValueOnce(validPassword);

            await expect(service.login(input)).rejects.toMatchObject(invalidCredentials);

            // Password verification must also be performed for nonexistent accounts
            expect(verifyPasswordMock).toHaveBeenCalledTimes(1);
            expect(verifyPasswordMock).toHaveBeenCalledWith(input.password, expectedHash);

            expect(sessionService.createSession).not.toHaveBeenCalled();
        });
    });

    describe('Account availability', () => {

        it.each(['SUSPENDED', 'DEACTIVATED'])('should reject an account with status %s', async status => {
            prisma.user.findUnique.mockResolvedValueOnce({
                ...activeUser,
                status
            });

            await expect(service.login(input)).rejects.toMatchObject(invalidCredentials);

            expect(verifyPasswordMock).toHaveBeenCalledWith(input.password, passwordHash);
            expect(sessionService.createSession).not.toHaveBeenCalled();
        });

        const inconsistentAccounts = [
            {description: 'a pending account with a verified email', user: pendingUser},
            {description: 'an active account with an unverified email', user: {...activeUser, emailVerifiedAt: null}}
        ];

        it.each(inconsistentAccounts)('should reject $description', async ({user}) => {
            prisma.user.findUnique.mockResolvedValueOnce(user);

            await expect(service.login(input)).rejects.toMatchObject(invalidCredentials);

            expect(verifyPasswordMock).toHaveBeenCalledWith(input.password, passwordHash);
            expect(sessionService.createSession).not.toHaveBeenCalled();
        });

        it('should require email verification after successful credential verification', async () => {
            prisma.user.findUnique.mockResolvedValueOnce(unverifiedUser);

            await expect(service.login(input)).rejects.toMatchObject({
                name: 'LoginError',
                code: 'EMAIL_VERIFICATION_REQUIRED'
            });

            expect(verifyPasswordMock).toHaveBeenCalledWith(input.password, passwordHash);
            expect(sessionService.createSession).not.toHaveBeenCalled();
        });

        it('should return a generic error if session creation is no longer available', async () => {
            sessionService.createSession.mockRejectedValueOnce(new SessionUnavailableError());

            await expect(service.login(input)).rejects.toMatchObject(invalidCredentials);

            expect(sessionService.createSession).toHaveBeenCalledTimes(1);
            expect(sessionService.createSession).toHaveBeenCalledWith(userId, passwordHash);
        });
    });

    describe('Unexpected errors', () => {

        const errorCases = [
            {
                description: 'account retrieval',
                mock: prisma.user.findUnique,
                sessionAttempts: 0
            },
            {
                description: 'password verification',
                mock: verifyPasswordMock,
                sessionAttempts: 0
            },
            {
                description: 'session creation',
                mock: sessionService.createSession,
                sessionAttempts: 1
            }
        ];

        it.each(errorCases)('should propagate unexpected errors during $description', async ({
            mock, sessionAttempts
        }) => {
            const error = new Error('Unexpected internal error');

            mock.mockRejectedValueOnce(error);

            await expect(service.login(input)).rejects.toBe(error);

            expect(sessionService.createSession).toHaveBeenCalledTimes(sessionAttempts);
        });
    });
});
