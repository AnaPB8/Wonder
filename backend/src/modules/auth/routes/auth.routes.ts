import {Router} from 'express';

import {registerSchema, verifyEmailSchema, resendVerificationSchema, loginSchema} from '../schemas/auth.schema.js';
import {RegistrationError, type RegistrationService} from '../services/registration.service.js';
import {EmailVerificationError, type EmailVerificationService} from '../services/email-verification.service.js';
import {type EmailVerificationResendService} from '../services/email-verification-resend.service.js';
import {LoginError, type LoginService} from '../services/login.service.js';
import {type SessionService} from '../services/session.service.js';
import {type SessionCookie} from '../http/session-cookie.js';
import {createAuthRateLimiters} from '../middleware/auth-rate-limit.middleware.js';
import {createRequireSession} from '../middleware/auth-session.middleware.js';

export interface AuthRouterDependencies {
    readonly registrationService: Pick<RegistrationService, 'register' | 'listInstitutions'>;
    readonly emailVerificationService: Pick<EmailVerificationService, 'verifyEmail'>;
    readonly emailVerificationResendService: Pick<EmailVerificationResendService, 'resendVerificationEmail'>;
    readonly loginService: Pick<LoginService, 'login'>;
    readonly sessionService: Pick<SessionService, 'validateSession' | 'revokeSession'>;
    readonly sessionCookie: SessionCookie;
}

// Creates the authentication routes with their required dependencies
export function createAuthRouter(dependencies: AuthRouterDependencies): Router {

    const {
        registrationService,
        emailVerificationService,
        emailVerificationResendService,
        loginService,
        sessionService,
        sessionCookie
    } = dependencies;

    const router = Router();
    const limiters = createAuthRateLimiters();
    const requireSession = createRequireSession(sessionService, sessionCookie);

    router.get('/institutions', async (_req, res) => {

        // Returns the institutions available for public registration
        const institutions = await registrationService.listInstitutions();

        res.status(200).json({institutions});
    });

    router.post('/register', limiters.registrationIp, async (req, res) => {

        // Validates and normalizes the registration input
        const result = registerSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_REGISTRATION_INPUT'});
            return;
        }

        try {
            await registrationService.register(result.data);
        } catch (error) {
            if (!(error instanceof RegistrationError)) {
                throw error;
            }

            if (error.code === 'INSTITUTION_NOT_FOUND') {
                res.status(400).json({code: 'INVALID_REGISTRATION_INPUT'});
                return;
            }

            if (error.code !== 'USER_ALREADY_EXISTS') {
                throw error;
            }
        }

        // Returns the same response for new and existing accounts
        // to reduce account enumeration through API responses
        res.status(202).json({code: 'REGISTRATION_REQUEST_ACCEPTED'});
    });

    router.post('/verify-email', limiters.verificationIp, limiters.verificationToken, async (req, res) => {

        // Validates the verification token and password before processing them
        const result = verifyEmailSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_VERIFICATION_REQUEST'});
            return;
        }

        try {
            await emailVerificationService.verifyEmail(
                result.data.token, result.data.password
            );
        } catch (error) {
            if (error instanceof EmailVerificationError
                && error.code === 'INVALID_VERIFICATION_REQUEST') {
                res.status(400).json({code: 'INVALID_VERIFICATION_REQUEST'});
                return;
            }

            throw error;
        }

        res.status(200).json({code: 'EMAIL_VERIFIED'});
    });

    router.post('/resend-verification', limiters.resendIp, limiters.resendUsername, async (req, res) => {

        // Validates and normalizes the credentials
        const result = resendVerificationSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_RESEND_INPUT'});
            return;
        }

        await emailVerificationResendService.resendVerificationEmail(
            result.data.username, result.data.password
        );

        // Returns a generic response to reduce account enumeration
        res.status(202).json({code: 'VERIFICATION_RESEND_REQUEST_ACCEPTED'});
    });

    router.post('/login', limiters.loginIp, limiters.loginUsername, async (req, res) => {

        // Validates and normalizes the login credentials
        const result = loginSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_LOGIN_INPUT'});
            return;
        }

        try {
            const session = await loginService.login(result.data);

            // Revokes the previous session associated with this browser
            const previousToken = sessionCookie.read(req);

            if (previousToken !== null) {
                await sessionService.revokeSession(previousToken);
            }

            // Sends the session token exclusively through the authentication cookie
            sessionCookie.set(res, session.token, session.expiresAt);

            res.status(200).json({
                code: 'LOGIN_SUCCESSFUL',
                user: session.user
            });
        } catch (error) {
            if (error instanceof LoginError) {
                if (error.code === 'INVALID_CREDENTIALS') {
                    res.status(401).json({code: 'INVALID_CREDENTIALS'});
                    return;
                }

                if (error.code === 'EMAIL_VERIFICATION_REQUIRED') {
                    res.status(403).json({code: 'EMAIL_VERIFICATION_REQUIRED'});
                    return;
                }
            }

            throw error;
        }
    });

    router.post('/logout', async (req, res) => {

        const token = sessionCookie.read(req);

        // Revokes the server-side session before clearing the cookie
        if (token !== null) {
            await sessionService.revokeSession(token);
        }

        sessionCookie.clear(res);

        res.status(204).end();
    });

    router.get('/session', requireSession, (_req, res) => {

        // Returns authenticated user information without session credentials
        res.status(200).json({
            code: 'SESSION_VALID',
            user: res.locals.sessionPrincipal
        });
    });

    return router;
}