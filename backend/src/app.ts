import express, {type Express, type ErrorRequestHandler} from 'express';

import {createAuthRouter, type AuthRouterDependencies} from './modules/auth/routes/auth.routes.js';
import {
    createTeacherRoleRequestRouter,
    type TeacherRoleRequestRouterDependencies
} from './modules/roles/routes/teacher-role-request.routes.js';
import {createOriginGuard} from './shared/middleware/origin.middleware.js';

type AppDependencies = AuthRouterDependencies & TeacherRoleRequestRouterDependencies;

// Creates the Express application with its required dependencies
export function createApp(
    dependencies: AppDependencies,
    applicationUrl: string
): Express {

    const app = express();
    app.disable('x-powered-by');

    // Prevents API responses from being stored in HTTP caches
    app.use('/api', (_req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });

    // Rejects state-changing API requests from untrusted origins
    app.use('/api', createOriginGuard(applicationUrl));

    app.use(express.json({limit: '16kb'}));

    app.get('/api/health', (_req, res) => {
        res.json({
            status: 'ok',
            application: 'Wonder API'
        });
    });

    app.use('/api/auth', createAuthRouter(dependencies));
    app.use('/api/roles/teacher-requests', createTeacherRoleRequestRouter(dependencies));

    app.use(errorHandler);

    return app;
}

// Handles request errors without exposing internal information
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

        if (error.type === 'charset.unsupported'
            || error.type === 'encoding.unsupported') {
            res.status(415).json({code: 'UNSUPPORTED_REQUEST_FORMAT'});
            return;
        }
    }

    console.error('Unexpected error while processing a request.');

    res.status(500).json({code: 'INTERNAL_SERVER_ERROR'});
};