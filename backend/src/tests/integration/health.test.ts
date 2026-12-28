import {describe, it, expect} from 'vitest';
import request from 'supertest';

import {createApp} from '../../app.js';
import {applicationUrl, createMockAuthDependencies} from './helpers/auth-app.js';

// Creates the application without initializing external services
const dependencies = createMockAuthDependencies();
const app = createApp(dependencies, applicationUrl);

// Integration tests for the health endpoint
describe('Health API', () => {

    it('should return the application health status', async () => {
        const response = await request(app).get('/api/health');

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: 'ok',
            application: 'Wonder API'
        });

        expect(dependencies.registrationService.register).not.toHaveBeenCalled();
        expect(dependencies.emailVerificationService.verifyEmail).not.toHaveBeenCalled();
        expect(dependencies.emailVerificationResendService.resendVerificationEmail).not.toHaveBeenCalled();
        expect(dependencies.loginService.login).not.toHaveBeenCalled();
        expect(dependencies.sessionService.validateSession).not.toHaveBeenCalled();
        expect(dependencies.sessionService.revokeSession).not.toHaveBeenCalled();
    });
});