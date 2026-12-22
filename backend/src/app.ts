import express, {type Express, type ErrorRequestHandler} from 'express';

import {createAuthRouter} from './modules/auth/routes/auth.routes.js';
import {type RegistrationService} from './modules/auth/services/registration.service.js';
import {type EmailVerificationService} from './modules/auth/services/email-verification.service.js';
import {type EmailVerificationResendService} from './modules/auth/services/email-verification-resend.service.js';

// Creates the Express application with its required dependencies
export function createApp(
    registrationService: Pick<RegistrationService, 'register'>,
    emailVerificationService: Pick<EmailVerificationService, 'verifyEmail'>,
    emailVerificationResendService: Pick<EmailVerificationResendService, 'resendVerificationEmail'>
): Express {

    const app = express();

    // Prevents exposing the Express framework in response headers
    app.disable('x-powered-by');

    // Limits the size of incoming JSON request bodies
    app.use(express.json({limit: '16kb'}));

    app.get('/api/health', (_req, res) => {
        res.json({
            status: 'ok',
            application: 'Wonder API'
        });
    });

    app.use('/api/auth', createAuthRouter(
        registrationService,
        emailVerificationService,
        emailVerificationResendService
    ));

    app.use(errorHandler);

    return app;
}

// Handles errors without exposing sensitive internal information
const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {

    if (res.headersSent) {
        next(error);
        return;
    }

    if (typeof error === 'object' && error !== null && 'type' in error) {

        if (error.type === 'entity.parse.failed') {
            res.status(400).json({code: 'INVALID_JSON'});
            return;
        }

        if (error.type === 'entity.too.large') {
            res.status(413).json({code: 'REQUEST_BODY_TOO_LARGE'});
            return;
        }

        if (error.type === 'charset.unsupported' || error.type === 'encoding.unsupported') {
            res.status(415).json({code: 'UNSUPPORTED_REQUEST_FORMAT'});
            return;
        }
    }

    console.error('Unexpected error while processing a request.');
    res.status(500).json({code: 'INTERNAL_SERVER_ERROR'});
};