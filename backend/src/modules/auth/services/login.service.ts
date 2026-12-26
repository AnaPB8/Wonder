import {type PrismaClient} from '../../../generated/prisma/client.js';

import {type LoginInput} from '../schemas/auth.schema.js';
import {verifyPassword} from './password.service.js';
import {
    SessionUnavailableError,
    type SessionService,
    type CreatedSession
} from './session.service.js';

type LoginErrorCode =
    | 'INVALID_CREDENTIALS'
    | 'EMAIL_VERIFICATION_REQUIRED';

export class LoginError extends Error {

    constructor(readonly code: LoginErrorCode) {
        super(code);
        this.name = 'LoginError';
    }
}

// Authenticates users and creates their sessions
export class LoginService {

    constructor(
        private readonly prisma: PrismaClient,
        private readonly sessionService: Pick<SessionService, 'createSession'>,
        private readonly dummyPasswordHash: string
    ) {}

    // Validates credentials and creates a session for an active account
    async login(input: LoginInput): Promise<CreatedSession> {

        const user = await this.prisma.user.findUnique({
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

        const passwordHash = user?.passwordCredential?.passwordHash;

        // Performs password verification even when credentials are unavailable
        const validPassword = await verifyPassword(
            input.password, passwordHash ?? this.dummyPasswordHash
        );

        if (!user || !passwordHash || !validPassword) {
            throw new LoginError('INVALID_CREDENTIALS');
        }

        // Reveals the verification requirement only after successful password verification
        if (user.status === 'PENDING_VERIFICATION'
            && user.emailVerifiedAt === null) {
            throw new LoginError('EMAIL_VERIFICATION_REQUIRED');
        }

        // Only active accounts with verified emails can authenticate
        if (user.status !== 'ACTIVE' || user.emailVerifiedAt === null) {
            throw new LoginError('INVALID_CREDENTIALS');
        }

        try {
            return await this.sessionService.createSession(user.id, passwordHash);
        } catch (error) {
            if (error instanceof SessionUnavailableError) {
                throw new LoginError('INVALID_CREDENTIALS');
            }

            throw error;
        }
    }
}