import {describe, it, expect} from 'vitest';
import request from 'supertest';

import {createApp} from '../../app.js';

// Creates the application without initializing external services
const app = createApp(
    {
        register: async () => {
            throw new Error('Registration should not be called');
        }
    },
    {
        verifyEmail: async () => {
            throw new Error('Email verification should not be called');
        }
    },
    {
        resendVerificationEmail: async () => {
            throw new Error('Email verification resend should not be called');
        }
    }
);

// Integration tests for the health endpoint
describe('Health API', () => {

    it('should return the application health status', async () => {
        const response = await request(app).get('/api/health');

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: 'ok',
            application: 'Wonder API'
        });
    });
});