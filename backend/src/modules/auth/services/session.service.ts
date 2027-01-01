import {randomInt} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

import {Prisma, type PrismaClient, type Role} from '../../../generated/prisma/client.js';

import {InvalidOpaqueTokenError} from '../../../shared/security/opaque-token.js';
import {
    generateSessionToken,
    hashSessionToken,
    SESSION_IDLE_TIMEOUT_MS
} from './session-token.service.js';

const MAX_TRANSACTION_ATTEMPTS = 3;
const SESSION_ACTIVITY_UPDATE_INTERVAL_MS = 30_000;
const TRANSACTION_RETRY_BASE_DELAY_MS = 50;
const TRANSACTION_RETRY_JITTER_MS = 50;

const SESSION_USER_SELECT = {
    id: true,
    username: true,
    institutionId: true,
    locale: true,
    status: true,
    emailVerifiedAt: true,
    roles: {
        select: {role: true}
    }
} satisfies Prisma.UserSelect;

type SessionUser = Prisma.UserGetPayload<{select: typeof SESSION_USER_SELECT}>;

export interface SessionPrincipal {
    readonly userId: string;
    readonly username: string;
    readonly institutionId: string;
    readonly locale: 'es' | 'en';
    readonly roles: readonly Role[];
}

export interface CreatedSession {
    readonly token: string;
    readonly expiresAt: Date;
    readonly user: SessionPrincipal;
}

// Represents a session that cannot be created
export class SessionUnavailableError extends Error {

    constructor() {
        super('SESSION_NOT_AVAILABLE');
        this.name = 'SessionUnavailableError';
    }
}

// Manages authentication session creation, validation and revocation
export class SessionService {

    constructor(private readonly prisma: PrismaClient) {}

    // Creates a session after rechecking the account state and credentials
    async createSession(
        userId: string,
        expectedPasswordHash: string
    ): Promise<CreatedSession> {

        return this.runTransaction(async tx => {

            const user = await tx.user.findUnique({
                where: {id: userId},
                select: {
                    ...SESSION_USER_SELECT,
                    passwordCredential: {
                        select: {passwordHash: true}
                    }
                }
            });

            if (!user || user.passwordCredential?.passwordHash !== expectedPasswordHash) {
                throw new SessionUnavailableError();
            }

            const principal = getSessionPrincipal(user);

            if (!principal) {
                throw new SessionUnavailableError();
            }

            const {
                token, tokenHash, createdAt, lastActivityAt, expiresAt
            } = generateSessionToken();

            // Stores only the token hash and session timestamps
            await tx.authSession.create({
                data: {
                    userId,
                    tokenHash: Uint8Array.from(tokenHash),
                    createdAt,
                    lastActivityAt,
                    expiresAt
                },
                select: {id: true}
            });

            return {
                token,
                expiresAt,
                user: principal
            };
        });
    }

    // Validates the session and periodically updates its last activity timestamp
    async validateSession(token: string): Promise<SessionPrincipal | null> {

        const tokenHash = getTokenHash(token);

        if (!tokenHash) {
            return null;
        }

        return this.runTransaction(async tx => {

            const session = await tx.authSession.findUnique({
                where: {tokenHash},
                select: {
                    id: true,
                    expiresAt: true,
                    lastActivityAt: true,
                    user: {
                        select: SESSION_USER_SELECT
                    }
                }
            });

            const now = new Date();

            // Enforces absolute expiration and inactivity limits
            if (!session
                || session.expiresAt.getTime() <= now.getTime()
                || now.getTime() - session.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS) {
                return null;
            }

            // Rebuilds the principal from the current account state and roles
            const principal = getSessionPrincipal(session.user);

            if (!principal) {
                return null;
            }

            // Reduces write contention when multiple requests share the same session
            if (now.getTime() - session.lastActivityAt.getTime()
                >= SESSION_ACTIVITY_UPDATE_INTERVAL_MS) {

                await tx.authSession.update({
                    where: {id: session.id},
                    data: {lastActivityAt: now},
                    select: {id: true}
                });
            }

            return principal;
        });
    }

    // Revokes the session associated with the supplied token
    async revokeSession(token: string): Promise<void> {

        const tokenHash = getTokenHash(token);

        if (!tokenHash) {
            return;
        }

        await this.prisma.authSession.deleteMany({
            where: {tokenHash}
        });
    }

    // Retries transactions affected by concurrent database operations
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

                // Reduces repeated contention between concurrent transaction retries
                const retryDelay = TRANSACTION_RETRY_BASE_DELAY_MS
                    * 2 ** (attempt - 1)
                    + randomInt(TRANSACTION_RETRY_JITTER_MS);

                await delay(retryDelay);

                return this.runTransaction(operation, attempt + 1);
            }

            throw error;
        }
    }
}

// Builds the authenticated user representation for an eligible account
function getSessionPrincipal(user: SessionUser): SessionPrincipal | null {

    if (user.status !== 'ACTIVE' || user.emailVerifiedAt === null) {
        return null;
    }

    return {
        userId: user.id,
        username: user.username,
        institutionId: user.institutionId,
        locale: user.locale,
        roles: user.roles.map(({role}) => role)
    };
}

// Validates the token and converts its hash to the database representation
function getTokenHash(token: string): Uint8Array<ArrayBuffer> | null {

    try {
        return Uint8Array.from(hashSessionToken(token));
    } catch (error) {
        if (error instanceof InvalidOpaqueTokenError) {
            return null;
        }

        throw error;
    }
}