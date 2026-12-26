import {createRateLimiter} from '../../../shared/middleware/rate-limit.middleware.js';
import {loginSchema, verifyEmailSchema, resendVerificationSchema} from '../schemas/auth.schema.js';

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const IP_LIMIT = 60;
const LOGIN_USERNAME_LIMIT = 10;
const VERIFICATION_TOKEN_LIMIT = 5;
const RESEND_USERNAME_LIMIT = 5;

// Creates independent rate limiters for authentication endpoints
export function createAuthRateLimiters() {

    const ipConfig = {
        windowMs: WINDOW_MS,
        limit: IP_LIMIT
    };

    return {
        registrationIp: createRateLimiter({
            ...ipConfig,
            identifier: 'registration-ip'
        }),

        verificationIp: createRateLimiter({
            ...ipConfig,
            identifier: 'verification-ip'
        }),

        verificationToken: createRateLimiter({
            identifier: 'verification-token',
            windowMs: WINDOW_MS,
            limit: VERIFICATION_TOKEN_LIMIT,
            getIdentifier: req => {
                const result = verifyEmailSchema.safeParse(req.body);

                return result.success ? result.data.token : undefined;
            }
        }),

        resendIp: createRateLimiter({
            ...ipConfig,
            identifier: 'resend-ip'
        }),

        resendUsername: createRateLimiter({
            identifier: 'resend-username',
            windowMs: WINDOW_MS,
            limit: RESEND_USERNAME_LIMIT,
            getIdentifier: req => {
                const result = resendVerificationSchema.safeParse(req.body);

                return result.success ? result.data.username : undefined;
            }
        }),

        loginIp: createRateLimiter({
            ...ipConfig,
            identifier: 'login-ip'
        }),

        loginUsername: createRateLimiter({
            identifier: 'login-username',
            windowMs: WINDOW_MS,
            limit: LOGIN_USERNAME_LIMIT,
            getIdentifier: req => {
                const result = loginSchema.safeParse(req.body);

                return result.success ? result.data.username : undefined;
            }
        })
    };
}