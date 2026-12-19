import {describe, it, expect} from 'vitest';
import request from 'supertest';

import {createApp} from '../../app.js';

// Authentication operations are not required by these tests
const app = createApp({
    register: () => {
        throw new Error('Registration is not required by these tests');
    }
}, {
    verifyEmail: () => {
        throw new Error('Email verification is not required by these tests');
    }
});

// Tests for the health endpoint
describe('GET /api/health', () => {

    it('should return status 200 and the expected response', async () => {
        const response = await request(app).get('/api/health');

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            status: 'ok',
            application: 'Wonder API'
        });
    });
});