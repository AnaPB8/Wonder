import {type PrismaClient} from '../../../generated/prisma/client.js';

import {type LoginInput} from '../schemas/auth.schema.js';
import {verifyPassword} from './password.service.js';
import {SessionUnavailableError, type SessionService, type CreatedSession} from './session.service.js';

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

    // Verifies the supplied credentials and creates an authentication session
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

        // Performs password verification even when the account does not exist
        const validPassword = await verifyPassword(
            input.password, passwordHash ?? this.dummyPasswordHash
        );

        if (!user || !passwordHash || !validPassword) {
            throw new LoginError('INVALID_CREDENTIALS');
        }

        // Rejects suspended and deactivated accounts
        if (user.status !== 'ACTIVE' && user.status !== 'PENDING_VERIFICATION') {
            throw new LoginError('INVALID_CREDENTIALS');
        }

        // Reveals the verification requirement only after credential verification
        if (user.status === 'PENDING_VERIFICATION' && user.emailVerifiedAt === null) {
            throw new LoginError('EMAIL_VERIFICATION_REQUIRED');
        }

        try {
            // Rechecks the account state and credentials during session creation
            return await this.sessionService.createSession(user.id, passwordHash);
        } catch (error) {
            if (error instanceof SessionUnavailableError) {
                throw new LoginError('INVALID_CREDENTIALS');
            }

            throw error;
        }
    }
}