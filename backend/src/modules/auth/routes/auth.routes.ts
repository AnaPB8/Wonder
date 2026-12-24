import {Router} from 'express';

import {registerSchema, verifyEmailSchema, resendVerificationSchema} from '../schemas/auth.schema.js';
import {RegistrationError, type RegistrationService} from '../services/registration.service.js';
import {EmailVerificationError, type EmailVerificationService} from '../services/email-verification.service.js';
import {type EmailVerificationResendService} from '../services/email-verification-resend.service.js';
import {createAuthRateLimiters} from '../middleware/auth-rate-limit.middleware.js';

// Creates the authentication routes with their required dependencies
export function createAuthRouter(
    registrationService: Pick<RegistrationService, 'register'>,
    emailVerificationService: Pick<EmailVerificationService, 'verifyEmail'>,
    emailVerificationResendService: Pick<EmailVerificationResendService, 'resendVerificationEmail'>
): Router {

    const router = Router();
    const limiters = createAuthRateLimiters();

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
            // Expected verification failures return a generic response
            if (error instanceof EmailVerificationError
                && error.code === 'INVALID_VERIFICATION_REQUEST') {
                res.status(400).json({code: 'INVALID_VERIFICATION_REQUEST'});
                return;
            }

            // Unexpected errors are handled by the global error handler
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

    return router;
}