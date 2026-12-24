import {createRateLimiter} from '../../../shared/middleware/rate-limit.middleware.js';
import {verifyEmailSchema, resendVerificationSchema} from '../schemas/auth.schema.js';

// Authentication rate limiting configuration
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const IP_LIMIT = 60;
const VERIFICATION_TOKEN_LIMIT = 5;
const RESEND_USERNAME_LIMIT = 5;

// Creates independent rate limiters for the authentication endpoints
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

            // Uses the validated verification token as the identifier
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

            // Uses the validated and normalized username as the identifier
            getIdentifier: req => {
                const result = resendVerificationSchema.safeParse(req.body);

                return result.success ? result.data.username : undefined;
            }
        })
    };
}