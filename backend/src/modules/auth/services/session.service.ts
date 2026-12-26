import {Prisma, type PrismaClient} from '../../../generated/prisma/client.js';

import {InvalidOpaqueTokenError} from '../../../shared/security/opaque-token.js';
import {
    generateSessionToken,
    hashSessionToken,
    SESSION_IDLE_TIMEOUT_MS
} from './session-token.service.js';

const MAX_TRANSACTION_ATTEMPTS = 3;

// User information required for session validation
const SESSION_USER_SELECT = {
    id: true,
    username: true,
    institutionId: true,
    locale: true,
    status: true,
    emailVerifiedAt: true,
    institutionVerifiedAt: true
} satisfies Prisma.UserSelect;

type SessionUser = Prisma.UserGetPayload<{select: typeof SESSION_USER_SELECT}>;

export interface SessionPrincipal {
    readonly userId: string;
    readonly username: string;
    readonly institutionId: string;
    readonly locale: 'es' | 'en';
    readonly access: 'RESTRICTED' | 'FULL';
}

export interface CreatedSession {
    readonly token: string;
    readonly expiresAt: Date;
    readonly user: SessionPrincipal;
}

// Represents an unavailable authentication session
export class SessionUnavailableError extends Error {

    constructor() {
        super('SESSION_NOT_AVAILABLE');
        this.name = 'SessionUnavailableError';
    }
}

// Manages authentication session creation, validation and revocation
export class SessionService {

    constructor(private readonly prisma: PrismaClient) {}

    // Creates a session after successful credential verification
    async createSession(userId: string, expectedPasswordHash: string): Promise<CreatedSession> {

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

            // Rechecks the credentials before creating the session
            if (!user || user.passwordCredential?.passwordHash !== expectedPasswordHash) {
                throw new SessionUnavailableError();
            }

            const principal = getSessionPrincipal(user);

            if (!principal) {
                throw new SessionUnavailableError();
            }

            const {token, tokenHash, createdAt, lastActivityAt, expiresAt} = generateSessionToken();

            // Persists only the token hash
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

    // Validates a session and updates its last activity timestamp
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

            // Enforces absolute and inactivity timeouts
            if (!session
                || session.expiresAt.getTime() <= now.getTime()
                || now.getTime() - session.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS) {
                return null;
            }

            // Rechecks the current account status and access level
            const principal = getSessionPrincipal(session.user);

            if (!principal) {
                return null;
            }

            // Prevents the last activity timestamp from moving backwards
            if (now.getTime() > session.lastActivityAt.getTime()) {
                await tx.authSession.update({
                    where: {id: session.id},
                    data: {lastActivityAt: now},
                    select: {id: true}
                });
            }

            return principal;
        });
    }

    // Revokes a session without revealing whether it exists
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
                return this.runTransaction(operation, attempt + 1);
            }

            throw error;
        }
    }
}

// Determines the access level from the current account state
function getSessionPrincipal(user: SessionUser): SessionPrincipal | null {

    if (user.emailVerifiedAt === null) {
        return null;
    }

    if (user.status !== 'ACTIVE' && user.status !== 'PENDING_VERIFICATION') {
        return null;
    }

    if (user.status === 'ACTIVE' && user.institutionVerifiedAt === null) {
        return null;
    }

    return {
        userId: user.id,
        username: user.username,
        institutionId: user.institutionId,
        locale: user.locale,
        access: user.status === 'ACTIVE' ? 'FULL' : 'RESTRICTED'
    };
}

// Returns the token hash or null if its representation is invalid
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