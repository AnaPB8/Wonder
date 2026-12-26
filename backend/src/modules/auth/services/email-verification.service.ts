import {Prisma, type PrismaClient} from '../../../generated/prisma/client.js';

import {verifyPassword} from './password.service.js';
import {
    generateEmailVerificationToken,
    hashEmailVerificationToken,
    InvalidEmailVerificationTokenError
} from './email-verification-token.service.js';

const MAX_TRANSACTION_ATTEMPTS = 3;
const RESEND_COOLDOWN_MS = 60 * 1000; // 1 minute

type EmailVerificationErrorCode =
    | 'VERIFICATION_NOT_AVAILABLE'
    | 'INVALID_VERIFICATION_REQUEST';

export class EmailVerificationError extends Error {

    constructor(readonly code: EmailVerificationErrorCode) {
        super(code);
        this.name = 'EmailVerificationError';
    }
}

// Manages the issuance and consumption of email verification tokens
export class EmailVerificationService {

    constructor(private readonly prisma: PrismaClient) {}

    // Generates a new token and invalidates any previous token
    // The supplied password hash must belong to previously verified credentials
    async issueToken(userId: string, expectedPasswordHash: string): Promise<string> {

        return this.runTransaction(async tx => {

            const user = await tx.user.findUnique({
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

            // Rechecks the account state and previously verified credentials
            if (!user
                || user.status !== 'PENDING_VERIFICATION'
                || user.emailVerifiedAt !== null
                || user.passwordCredential?.passwordHash !== expectedPasswordHash) {
                throw new EmailVerificationError('VERIFICATION_NOT_AVAILABLE');
            }

            const now = new Date();
            const previousToken = user.emailVerificationToken;

            // Prevents consecutive token replacements within the cooldown period
            if (previousToken
                && now.getTime() - previousToken.createdAt.getTime() < RESEND_COOLDOWN_MS) {
                throw new EmailVerificationError('VERIFICATION_NOT_AVAILABLE');
            }

            const {token, tokenHash, createdAt, expiresAt} = generateEmailVerificationToken(now);

            const tokenData = {
                tokenHash: Uint8Array.from(tokenHash),
                createdAt,
                expiresAt
            };

            // Stores the hash and replaces any previous token
            await tx.emailVerificationToken.upsert({
                where: {userId},
                create: {userId, ...tokenData},
                update: tokenData
            });

            // The original token is returned internally for email delivery
            return token;
        });
    }

    // Verifies the email address and consumes the corresponding token
    async verifyEmail(token: string, password: string): Promise<void> {

        let tokenHash: Uint8Array<ArrayBuffer>;

        try {
            tokenHash = Uint8Array.from(hashEmailVerificationToken(token));
        } catch (error) {
            if (error instanceof InvalidEmailVerificationTokenError) {
                throw new EmailVerificationError('INVALID_VERIFICATION_REQUEST');
            }

            throw error;
        }

        // Retrieves the token and the information required for verification
        const record = await this.prisma.emailVerificationToken.findUnique({
            where: {tokenHash},
            select: {
                userId: true,
                expiresAt: true,
                user: {
                    select: {
                        status: true,
                        emailVerifiedAt: true,
                        passwordCredential: {
                            select: {passwordHash: true}
                        }
                    }
                }
            }
        });

        if (!record
            || record.expiresAt.getTime() <= Date.now()
            || record.user.status !== 'PENDING_VERIFICATION'
            || record.user.emailVerifiedAt !== null) {
            throw new EmailVerificationError('INVALID_VERIFICATION_REQUEST');
        }

        const passwordHash = record.user.passwordCredential?.passwordHash;

        // Confirms knowledge of the password from the original registration
        if (!passwordHash || !await verifyPassword(password, passwordHash)) {
            throw new EmailVerificationError('INVALID_VERIFICATION_REQUEST');
        }

        // Updates the account and consumes the token atomically
        await this.runTransaction(async tx => {

            const now = new Date();

            // Rechecks the account state and credentials
            const updated = await tx.user.updateMany({
                where: {
                    id: record.userId,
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

            if (updated.count !== 1) {
                throw new EmailVerificationError('INVALID_VERIFICATION_REQUEST');
            }

            // Ensures that the token has not expired, been replaced or consumed
            const consumed = await tx.emailVerificationToken.deleteMany({
                where: {
                    userId: record.userId,
                    tokenHash,
                    expiresAt: {gt: now}
                }
            });

            if (consumed.count !== 1) {
                throw new EmailVerificationError('INVALID_VERIFICATION_REQUEST');
            }
        });
    }

    // Activates the account and consumes the verification token atomically
    private async runTransaction<T>(
        operation: (tx: Prisma.TransactionClient) => Promise<T>,
        attempt = 1
    ): Promise<T> {

        try {
            return await this.prisma.$transaction(operation, {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable
            });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError
                && error.code === 'P2034'
                && attempt < MAX_TRANSACTION_ATTEMPTS) {
                return this.runTransaction(operation, attempt + 1);
            }

            throw error;
        }
    }
}