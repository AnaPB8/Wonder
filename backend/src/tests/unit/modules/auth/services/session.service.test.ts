import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {Prisma, type PrismaClient} from '../../../../../generated/prisma/client.js';
import {SessionService, SessionUnavailableError} from '../../../../../modules/auth/services/session.service.js';
import {
    hashSessionToken,
    SESSION_IDLE_TIMEOUT_MS
} from '../../../../../modules/auth/services/session-token.service.js';

// Unit tests for authentication session lifecycle management
describe('Session service', () => {

    const now = new Date('2026-12-25T12:00:00.000Z');
    const expiresAt = new Date('2026-12-25T20:00:00.000Z');

    // Example identifiers and credentials used only for testing
    const userId = '11111111-1111-4111-8111-111111111111';
    const institutionId = '22222222-2222-4222-8222-222222222222';
    const sessionId = '33333333-3333-4333-8333-333333333333';
    const passwordHash = 'example-password-hash';

    const token = Buffer.alloc(32).toString('base64url');
    const tokenHash = Uint8Array.from(hashSessionToken(token));

    const activeUser = {
        id: userId,
        username: 'wonder_user',
        institutionId,
        locale: 'es',
        status: 'ACTIVE',
        emailVerifiedAt: now,
        roles: [{role: 'STUDENT'}]
    };

    const pendingUser = {
        ...activeUser,
        status: 'PENDING_VERIFICATION'
    };

    const registeredUser = {
        ...activeUser,
        passwordCredential: {passwordHash}
    };

    const validSession = {
        id: sessionId,
        expiresAt,
        lastActivityAt: new Date(now.getTime() - 5 * 60 * 1000),
        user: activeUser
    };

    const expectedPrincipal = {
        userId,
        username: activeUser.username,
        institutionId: activeUser.institutionId,
        locale: activeUser.locale,
        roles: ['STUDENT']
    };

    const userSelect = {
        id: true,
        username: true,
        institutionId: true,
        locale: true,
        status: true,
        emailVerifiedAt: true,
        roles: {
            select: {role: true}
        }
    };

    // Mocked database operations executed within a transaction
    const tx = {
        user: {
            findUnique: vi.fn()
        },
        authSession: {
            create: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn()
        }
    };

    // Simulates Prisma transactions without accessing the database
    const prisma = {
        authSession: {
            deleteMany: vi.fn()
        },
        $transaction: vi.fn((operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
    };

    const service = new SessionService(prisma as unknown as PrismaClient);

    beforeEach(() => {
        vi.resetAllMocks();

        // Uses a fixed date to test expiration deterministically
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(now);

        prisma.$transaction.mockImplementation(operation => operation(tx));

        tx.user.findUnique.mockResolvedValue(registeredUser);
        tx.authSession.create.mockResolvedValue({id: sessionId});
        tx.authSession.findUnique.mockResolvedValue(validSession);
        tx.authSession.update.mockResolvedValue({id: sessionId});

        prisma.authSession.deleteMany.mockResolvedValue({count: 1});
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('Session creation', () => {

        it('should create a session for an active account with a verified email', async () => {
            const result = await service.createSession(userId, passwordHash);

            expect(result.token).toHaveLength(43);
            expect(result.expiresAt).toEqual(expiresAt);
            expect(result.user).toEqual(expectedPrincipal);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: userId},
                select: {
                    ...userSelect,
                    passwordCredential: {
                        select: {passwordHash: true}
                    }
                }
            });

            // Only the token hash must be persisted
            expect(tx.authSession.create).toHaveBeenCalledWith({
                data: {
                    userId,
                    tokenHash: Uint8Array.from(hashSessionToken(result.token)),
                    createdAt: now,
                    lastActivityAt: now,
                    expiresAt
                },
                select: {id: true}
            });

            expect(tx.authSession.create).toHaveBeenCalledTimes(1);

            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it('should generate independent sessions for the same user', async () => {
            const first = await service.createSession(userId, passwordHash);
            const second = await service.createSession(userId, passwordHash);

            expect(first.token).not.toBe(second.token);
            expect(hashSessionToken(first.token)).not.toEqual(hashSessionToken(second.token));
            expect(tx.authSession.create).toHaveBeenCalledTimes(2);
        });

        const unavailableUsers = [
            {description: 'a nonexistent account', user: null},
            {description: 'an account without credentials', user: {...registeredUser, passwordCredential: null}},
            {
                description: 'an account with changed credentials',
                user: {...registeredUser, passwordCredential: {passwordHash: 'changed-hash'}}
            },
            {
                description: 'an unverified email',
                user: {...registeredUser, status: 'PENDING_VERIFICATION', emailVerifiedAt: null}
            },
            {description: 'a suspended account', user: {...registeredUser, status: 'SUSPENDED'}},
            {description: 'a deactivated account', user: {...registeredUser, status: 'DEACTIVATED'}},
            {
                description: 'a pending account with a verified email',
                user: {...pendingUser, passwordCredential: {passwordHash}}
            },
            {
                description: 'an active account with an unverified email',
                user: {...registeredUser, emailVerifiedAt: null}
            }
        ];

        it.each(unavailableUsers)('should reject session creation for $description', async ({user}) => {
            tx.user.findUnique.mockResolvedValueOnce(user);

            await expect(service.createSession(userId, passwordHash))
                .rejects.toThrow(SessionUnavailableError);

            expect(tx.authSession.create).not.toHaveBeenCalled();
        });
    });

    describe('Session validation', () => {

        it('should validate a session belonging to an active account with a verified email', async () => {
            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.findUnique).toHaveBeenCalledWith({
                where: {tokenHash},
                select: {
                    id: true,
                    expiresAt: true,
                    lastActivityAt: true,
                    user: {
                        select: userSelect
                    }
                }
            });

            expect(tx.authSession.update).toHaveBeenCalledWith({
                where: {id: sessionId},
                data: {lastActivityAt: now},
                select: {id: true}
            });

            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it('should retrieve the current roles on each session validation', async () => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                user: {
                    ...activeUser,
                    roles: [
                        {role: 'STUDENT'},
                        {role: 'TEACHER'}
                    ]
                }
            });

            await expect(service.validateSession(token))
                .resolves.toEqual({
                    ...expectedPrincipal,
                    roles: ['STUDENT', 'TEACHER']
                });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(2);
        });

        it('should not assign implicit roles to a user without roles', async () => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                user: {...activeUser, roles: []}
            });

            await expect(service.validateSession(token))
                .resolves.toEqual({...expectedPrincipal, roles: []});
        });

        it.each([1, 15_000, 29_999])('should avoid updating recent activity after %i milliseconds', async elapsedTime => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                lastActivityAt: new Date(now.getTime() - elapsedTime)
            });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(1);
            expect(tx.authSession.update).not.toHaveBeenCalled();
        });

        it.each([30_000, 30_001])('should update last activity after %i milliseconds', async elapsedTime => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                lastActivityAt: new Date(now.getTime() - elapsedTime)
            });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.update).toHaveBeenCalledTimes(1);

            expect(tx.authSession.update).toHaveBeenCalledWith({
                where: {id: sessionId},
                data: {lastActivityAt: now},
                select: {id: true}
            });
        });

        it('should retrieve current roles even when the last activity timestamp is not updated', async () => {
            tx.authSession.findUnique
                .mockResolvedValueOnce({
                    ...validSession,
                    lastActivityAt: now,
                    user: {
                        ...activeUser,
                        roles: [{role: 'STUDENT'}, {role: 'TEACHER'}]
                    }
                })
                .mockResolvedValueOnce({
                    ...validSession,
                    lastActivityAt: now,
                    user: {
                        ...activeUser,
                        roles: [{role: 'STUDENT'}]
                    }
                });

            await expect(service.validateSession(token))
                .resolves.toEqual({
                    ...expectedPrincipal,
                    roles: ['STUDENT', 'TEACHER']
                });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.authSession.update).not.toHaveBeenCalled();
        });

        it('should reject a suspended account even when the session activity is recent', async () => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                lastActivityAt: now,
                user: {...activeUser, status: 'SUSPENDED'}
            });

            await expect(service.validateSession(token)).resolves.toBeNull();

            expect(tx.authSession.update).not.toHaveBeenCalled();
        });

        const invalidSessions = [
            {description: 'a nonexistent session', session: null},
            {description: 'a session expiring at the current time', session: {...validSession, expiresAt: now}},
            {
                description: 'an expired session',
                session: {...validSession, expiresAt: new Date(now.getTime() - 1)}
            },
            {
                description: 'a session reaching the inactivity limit',
                session: {...validSession, lastActivityAt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS)}
            },
            {
                description: 'an inactive session',
                session: {...validSession, lastActivityAt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS - 1)}
            },
            {
                description: 'an account with an unverified email',
                session: {...validSession, user: {...activeUser, emailVerifiedAt: null}}
            },
            {
                description: 'a suspended account',
                session: {...validSession, user: {...activeUser, status: 'SUSPENDED'}}
            },
            {
                description: 'a deactivated account',
                session: {...validSession, user: {...activeUser, status: 'DEACTIVATED'}}
            },
            {
                description: 'a pending account with a verified email',
                session: {...validSession, user: pendingUser}
            },
            {
                description: 'a pending account with an unverified email',
                session: {...validSession, user: {...pendingUser, emailVerifiedAt: null}}
            }
        ];

        it.each(invalidSessions)('should reject $description', async ({session}) => {
            tx.authSession.findUnique.mockResolvedValueOnce(session);

            await expect(service.validateSession(token)).resolves.toBeNull();

            expect(tx.authSession.update).not.toHaveBeenCalled();
        });

        it('should accept a session immediately before both expiration limits', async () => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                expiresAt: new Date(now.getTime() + 1),
                lastActivityAt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS + 1)
            });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.update).toHaveBeenCalledTimes(1);
        });

        const invalidTokens = [
            {description: 'a malformed token', token: 'invalid'},
            {description: 'a non-canonical token', token: `${token.slice(0, -1)}B`}
        ];

        it.each(invalidTokens)('should reject $description without accessing the database', async ({token}) => {
            await expect(service.validateSession(token)).resolves.toBeNull();

            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it.each([
            {description: 'equal', timestamp: now},
            {description: 'later', timestamp: new Date(now.getTime() + 1)}
        ])('should preserve a last activity timestamp that is $description to the current time', async ({timestamp}) => {
            tx.authSession.findUnique.mockResolvedValueOnce({
                ...validSession,
                lastActivityAt: timestamp
            });

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(tx.authSession.update).not.toHaveBeenCalled();
        });
    });

    describe('Session revocation', () => {

        it.each([
            {description: 'an existing session', count: 1},
            {description: 'a nonexistent session', count: 0}
        ])('should handle revocation of $description', async ({count}) => {
            prisma.authSession.deleteMany.mockResolvedValueOnce({count});

            await expect(service.revokeSession(token)).resolves.toBeUndefined();

            expect(prisma.authSession.deleteMany).toHaveBeenCalledWith({
                where: {tokenHash}
            });
        });

        it('should ignore an invalid token without accessing the database', async () => {
            await expect(service.revokeSession('invalid')).resolves.toBeUndefined();

            expect(prisma.authSession.deleteMany).not.toHaveBeenCalled();
        });
    });

    describe('Transaction retry policy', () => {

        const conflict = new Prisma.PrismaClientKnownRequestError('Transaction conflict', {
            code: 'P2034',
            clientVersion: 'test'
        });

        it('should retry session creation after a concurrent database conflict', async () => {
            prisma.$transaction.mockRejectedValueOnce(conflict);

            await expect(service.createSession(userId, passwordHash)).resolves.toBeDefined();

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.authSession.create).toHaveBeenCalledTimes(1);
        });

        it('should retry session validation after a concurrent database conflict', async () => {
            prisma.$transaction.mockRejectedValueOnce(conflict);

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.authSession.update).toHaveBeenCalledTimes(1);
        });

        it('should avoid a redundant activity update after another transaction has updated the session', async () => {
            tx.authSession.findUnique
                .mockResolvedValueOnce(validSession)
                .mockResolvedValueOnce({
                    ...validSession,
                    lastActivityAt: now
                });

            tx.authSession.update.mockRejectedValueOnce(conflict);

            await expect(service.validateSession(token))
                .resolves.toEqual(expectedPrincipal);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.authSession.update).toHaveBeenCalledTimes(1);
        });

        it('should recheck current roles after a concurrent database conflict', async () => {
            tx.authSession.findUnique
                .mockResolvedValueOnce(validSession)
                .mockResolvedValueOnce({
                    ...validSession,
                    lastActivityAt: now,
                    user: {
                        ...activeUser,
                        roles: [{role: 'STUDENT'}, {role: 'TEACHER'}]
                    }
                });

            tx.authSession.update.mockRejectedValueOnce(conflict);

            await expect(service.validateSession(token))
                .resolves.toEqual({
                    ...expectedPrincipal,
                    roles: ['STUDENT', 'TEACHER']
                });

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.authSession.update).toHaveBeenCalledTimes(1);
        });

        it('should reject a session revoked before the transaction is retried', async () => {
            tx.authSession.findUnique
                .mockResolvedValueOnce(validSession)
                .mockResolvedValueOnce(null);

            tx.authSession.update.mockRejectedValueOnce(conflict);

            await expect(service.validateSession(token)).resolves.toBeNull();

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.authSession.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.authSession.update).toHaveBeenCalledTimes(1);
        });

        it('should reject a transaction after three unsuccessful attempts', async () => {
            prisma.$transaction.mockRejectedValue(conflict);

            await expect(service.createSession(userId, passwordHash)).rejects.toBe(conflict);

            expect(prisma.$transaction).toHaveBeenCalledTimes(3);
        });

        it('should reject session validation after three unsuccessful attempts', async () => {
            prisma.$transaction.mockRejectedValue(conflict);

            await expect(service.validateSession(token)).rejects.toBe(conflict);

            expect(prisma.$transaction).toHaveBeenCalledTimes(3);
        });

        it('should not retry unrelated database errors', async () => {
            const error = new Error('Unexpected database error');

            prisma.$transaction.mockRejectedValueOnce(error);

            await expect(service.createSession(userId, passwordHash)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });
    });

    describe('Unexpected database errors', () => {

        const errorCases = [
            {
                description: 'session creation',
                operation: () => service.createSession(userId, passwordHash),
                mock: tx.authSession.create
            },
            {
                description: 'session activity update',
                operation: () => service.validateSession(token),
                mock: tx.authSession.update
            },
            {
                description: 'session revocation',
                operation: () => service.revokeSession(token),
                mock: prisma.authSession.deleteMany
            }
        ];

        it.each(errorCases)('should propagate unexpected errors during $description', async ({operation, mock}) => {
            const error = new Error('Unexpected database error');

            mock.mockRejectedValueOnce(error);

            await expect(operation()).rejects.toBe(error);
        });
    });
});