import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {Prisma, type PrismaClient} from '../../../../../generated/prisma/client.js';
import {EmailVerificationService} from '../../../../../modules/auth/services/email-verification.service.js';
import {hashEmailVerificationToken} from '../../../../../modules/auth/services/email-verification-token.service.js';
import {verifyPassword} from '../../../../../modules/auth/services/password.service.js';

// Replaces password verification with a mock
vi.mock('../../../../../modules/auth/services/password.service.js', () => ({
    verifyPassword: vi.fn()
}));

// Unit tests for email verification and token lifecycle management
describe('Email verification service', () => {

    const now = new Date('2026-12-16T12:00:00.000Z');
    const expiresAt = new Date('2026-12-17T12:00:00.000Z');

    const userId = '11111111-1111-4111-8111-111111111111';
    const password = 'ExamplePassword123!';
    const passwordHash = 'example-password-hash';

    const token = Buffer.alloc(32, 1).toString('base64url');
    const tokenHash = Uint8Array.from(hashEmailVerificationToken(token));

    const pendingUser = {
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null
    };

    // Represents an eligible user without a previous verification token
    const issuanceUser = {
        ...pendingUser,
        passwordCredential: {passwordHash},
        emailVerificationToken: null
    };

    const validRecord = {
        userId,
        expiresAt,
        user: {
            ...pendingUser,
            passwordCredential: {passwordHash}
        }
    };

    const invalidRequest = {
        name: 'EmailVerificationError',
        code: 'INVALID_VERIFICATION_REQUEST'
    };

    const unavailableVerification = {
        name: 'EmailVerificationError',
        code: 'VERIFICATION_NOT_AVAILABLE'
    };

    // Mocked database operations executed within a transaction
    const tx = {
        user: {
            findUnique: vi.fn(),
            updateMany: vi.fn()
        },
        emailVerificationToken: {
            upsert: vi.fn(),
            deleteMany: vi.fn()
        }
    };

    // Simulates Prisma transactions without accessing the database
    const prisma = {
        emailVerificationToken: {
            findUnique: vi.fn()
        },
        $transaction: vi.fn((operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
    };

    const service = new EmailVerificationService(prisma as unknown as PrismaClient);
    const verifyPasswordMock = vi.mocked(verifyPassword);

    beforeEach(() => {
        vi.resetAllMocks();

        // Uses a fixed date to test expiration and cooldown deterministically
        vi.useFakeTimers({toFake: ['Date']});
        vi.setSystemTime(now);

        prisma.$transaction.mockImplementation(operation => operation(tx));
        prisma.emailVerificationToken.findUnique.mockResolvedValue(validRecord);

        tx.user.findUnique.mockResolvedValue(issuanceUser);
        tx.user.updateMany.mockResolvedValue({count: 1});
        tx.emailVerificationToken.upsert.mockResolvedValue({});
        tx.emailVerificationToken.deleteMany.mockResolvedValue({count: 1});

        verifyPasswordMock.mockResolvedValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Builds the expected database representation of a token
    function expectedTokenData(value: string, createdAt = now) {
        return {
            tokenHash: Uint8Array.from(hashEmailVerificationToken(value)),
            createdAt,
            expiresAt: new Date(createdAt.getTime() + 24 * 60 * 60 * 1000)
        };
    }

    describe('Token issuance', () => {

        it('should store only the hash and timestamps of the generated token', async () => {
            const result = await service.issueToken(userId, passwordHash);
            const data = expectedTokenData(result);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: userId},
                select: {
                    status: true,
                    emailVerifiedAt: true,
                    passwordCredential: {
                        select: {passwordHash: true}
                    },
                    emailVerificationToken: {
                        select: {createdAt: true}
                    }
                }
            });

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable
            });

            expect(tx.emailVerificationToken.upsert).toHaveBeenCalledTimes(1);
            expect(tx.emailVerificationToken.upsert).toHaveBeenCalledWith({
                where: {userId},
                create: {userId, ...data},
                update: data
            });
        });

        // Checks token replacement at and beyond the cooldown boundary
        it.each([60000, 60001, 24 * 60 * 60 * 1000])(
            'should replace the previous token after %i milliseconds', async elapsedTime => {
                const first = await service.issueToken(userId, passwordHash);
                const firstData = expectedTokenData(first);

                const nextTime = new Date(now.getTime() + elapsedTime);

                vi.setSystemTime(nextTime);

                // Simulates the previously persisted token
                tx.user.findUnique.mockResolvedValueOnce({
                    ...issuanceUser,
                    emailVerificationToken: {createdAt: now}
                });

                const second = await service.issueToken(userId, passwordHash);
                const secondData = expectedTokenData(second, nextTime);

                expect(first).not.toBe(second);
                expect(firstData.tokenHash).not.toEqual(secondData.tokenHash);

                expect(tx.emailVerificationToken.upsert).toHaveBeenCalledTimes(2);
                expect(tx.emailVerificationToken.upsert).toHaveBeenNthCalledWith(1, {
                    where: {userId},
                    create: {userId, ...firstData},
                    update: firstData
                });

                expect(tx.emailVerificationToken.upsert).toHaveBeenNthCalledWith(2, {
                    where: {userId},
                    create: {userId, ...secondData},
                    update: secondData
                });
            }
        );

        const invalidUsers = [
            {description: 'a nonexistent user', user: null},
            {description: 'an active user', user: {...issuanceUser, status: 'ACTIVE'}},
            {description: 'a suspended user', user: {...issuanceUser, status: 'SUSPENDED'}},
            {description: 'a deactivated user', user: {...issuanceUser, status: 'DEACTIVATED'}},
            {description: 'an already verified email', user: {...issuanceUser, emailVerifiedAt: now}},
            {
                description: 'missing password credentials',
                user: {...issuanceUser, passwordCredential: null}
            },
            {
                description: 'changed password credentials',
                user: {...issuanceUser, passwordCredential: {passwordHash: 'different-password-hash'}}
            }
        ];

        it.each(invalidUsers)('should reject token issuance involving $description', async ({user}) => {
            tx.user.findUnique.mockResolvedValueOnce(user);

            await expect(service.issueToken(userId, passwordHash))
                .rejects.toMatchObject(unavailableVerification);

            expect(tx.emailVerificationToken.upsert).not.toHaveBeenCalled();
        });
    });

    describe('Resend cooldown', () => {

        // Checks elapsed times below the minimum cooldown period
        it.each([0, 1, 59999])('should reject token replacement after %i milliseconds', async elapsedTime => {
            const previousCreationTime = new Date(now.getTime() - elapsedTime);

            tx.user.findUnique.mockResolvedValueOnce({
                ...issuanceUser,
                emailVerificationToken: {createdAt: previousCreationTime}
            });

            await expect(service.issueToken(userId, passwordHash))
                .rejects.toMatchObject(unavailableVerification);

            expect(tx.emailVerificationToken.upsert).not.toHaveBeenCalled();
        });
    });

    describe('Successful email verification', () => {

        it('should activate the account and consume the verification token atomically', async () => {
            await service.verifyEmail(token, password);

            expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledTimes(1);
            expect(verifyPasswordMock).toHaveBeenCalledWith(password, passwordHash);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable
            });

            expect(tx.user.updateMany).toHaveBeenCalledWith({
                where: {
                    id: userId,
                    status: 'PENDING_VERIFICATION',
                    emailVerifiedAt: null,
                    passwordCredential: {
                        is: {passwordHash}
                    }
                },
                data: {
                    emailVerifiedAt: now,
                    status: 'ACTIVE'
                }
            });

            expect(tx.emailVerificationToken.deleteMany).toHaveBeenCalledWith({
                where: {
                    userId,
                    tokenHash,
                    expiresAt: {gt: now}
                }
            });
        });

        it('should locate the token using its hash instead of its original value', async () => {
            await service.verifyEmail(token, password);

            expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledWith({
                where: {tokenHash},
                select: expect.any(Object)
            });
        });
    });

    describe('Verification request validation', () => {

        it('should reject a malformed token before accessing the database', async () => {
            await expect(service.verifyEmail('invalid-token', password))
                .rejects.toMatchObject(invalidRequest);

            expect(prisma.emailVerificationToken.findUnique).not.toHaveBeenCalled();
            expect(verifyPasswordMock).not.toHaveBeenCalled();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        const invalidRecords = [
            {description: 'a nonexistent token', record: null},
            {
                description: 'an expired token',
                record: {...validRecord, expiresAt: new Date(now.getTime() - 1)}
            },
            {
                description: 'a token at its expiration time',
                record: {...validRecord, expiresAt: now}
            },
            {
                description: 'an already verified email',
                record: {...validRecord, user: {...validRecord.user, emailVerifiedAt: now}}
            },
            {
                description: 'an active user',
                record: {...validRecord, user: {...validRecord.user, status: 'ACTIVE'}}
            },
            {
                description: 'a suspended user',
                record: {...validRecord, user: {...validRecord.user, status: 'SUSPENDED'}}
            },
            {
                description: 'a deactivated user',
                record: {...validRecord, user: {...validRecord.user, status: 'DEACTIVATED'}}
            },
            {
                description: 'missing password credentials',
                record: {...validRecord, user: {...validRecord.user, passwordCredential: null}}
            }
        ];

        it.each(invalidRecords)('should reject verification involving $description', async ({record}) => {
            prisma.emailVerificationToken.findUnique.mockResolvedValueOnce(record);

            await expect(service.verifyEmail(token, password))
                .rejects.toMatchObject(invalidRequest);

            expect(verifyPasswordMock).not.toHaveBeenCalled();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('should reject verification with an incorrect password', async () => {
            verifyPasswordMock.mockResolvedValueOnce(false);

            await expect(service.verifyEmail(token, password))
                .rejects.toMatchObject(invalidRequest);

            expect(verifyPasswordMock).toHaveBeenCalledWith(password, passwordHash);
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('should propagate unexpected password verification errors', async () => {
            const error = new Error('Invalid stored password hash');

            verifyPasswordMock.mockRejectedValueOnce(error);

            await expect(service.verifyEmail(token, password)).rejects.toBe(error);

            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });

    describe('Concurrent verification operations', () => {

        it('should reject verification if the account can no longer be updated', async () => {
            tx.user.updateMany.mockResolvedValueOnce({count: 0});

            await expect(service.verifyEmail(token, password))
                .rejects.toMatchObject(invalidRequest);

            expect(tx.emailVerificationToken.deleteMany).not.toHaveBeenCalled();
        });

        it('should reject verification if the token can no longer be consumed', async () => {
            tx.emailVerificationToken.deleteMany.mockResolvedValueOnce({count: 0});

            await expect(service.verifyEmail(token, password))
                .rejects.toMatchObject(invalidRequest);

            expect(tx.user.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.emailVerificationToken.deleteMany).toHaveBeenCalledTimes(1);
        });
    });

    describe('Transaction retry policy', () => {

        const conflict = new Prisma.PrismaClientKnownRequestError('Transaction conflict', {
            code: 'P2034',
            clientVersion: 'test'
        });

        it('should retry a transaction after a concurrent database conflict', async () => {
            prisma.$transaction.mockRejectedValueOnce(conflict);

            await expect(service.issueToken(userId, passwordHash)).resolves.toHaveLength(43);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.emailVerificationToken.upsert).toHaveBeenCalledTimes(1);
        });

        // Simulates another transaction issuing a token before the retry
        it('should recheck the resend cooldown after a transaction conflict', async () => {
            prisma.$transaction.mockImplementationOnce(async operation => {
                await operation(tx);

                throw conflict;
            });

            tx.user.findUnique
                .mockResolvedValueOnce(issuanceUser)
                .mockResolvedValueOnce({
                    ...issuanceUser,
                    emailVerificationToken: {createdAt: now}
                });

            await expect(service.issueToken(userId, passwordHash))
                .rejects.toMatchObject(unavailableVerification);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.emailVerificationToken.upsert).toHaveBeenCalledTimes(1);
        });

        it('should reject a transaction after three unsuccessful attempts', async () => {
            prisma.$transaction.mockRejectedValue(conflict);

            await expect(service.issueToken(userId, passwordHash)).rejects.toBe(conflict);

            expect(prisma.$transaction).toHaveBeenCalledTimes(3);
        });

        it('should not retry unrelated database errors', async () => {
            const error = new Error('Unexpected database error');

            prisma.$transaction.mockRejectedValueOnce(error);

            await expect(service.issueToken(userId, passwordHash)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });
    });
});