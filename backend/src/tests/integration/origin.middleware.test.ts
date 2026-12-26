import {describe, it, expect} from 'vitest';
import express from 'express';
import request from 'supertest';

import {createOriginGuard} from '../../shared/middleware/origin.middleware.js';

// Integration tests for origin-based CSRF protection
describe('Origin guard', () => {

    const applicationUrl = 'https://wonder.example';

    const app = express();

    app.all('/test', createOriginGuard(applicationUrl), (_req, res) => {
        res.sendStatus(204);
    });

    describe('Safe HTTP methods', () => {

        it.each(['get', 'head', 'options'] as const)('should allow %s requests without an origin', async method => {
            const response = await request(app)[method]('/test');

            expect(response.status).toBe(204);
        });
    });

    describe('State-changing HTTP methods', () => {

        it.each(['post', 'put', 'patch', 'delete'] as const)('should allow %s requests from the trusted origin', async method => {
            const response = await request(app)[method]('/test')
                .set('Origin', applicationUrl);

            expect(response.status).toBe(204);
        });

        const invalidOrigins = [
            'null',
            'https://external.example',
            'https://sub.wonder.example',
            'https://wonder.example.external.example',
            'http://wonder.example',
            'https://wonder.example:8443',
            'https://wonder.example/app'
        ];

        it.each(invalidOrigins)('should reject requests from %s', async origin => {
            const response = await request(app)
                .post('/test')
                .set('Origin', origin);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INVALID_ORIGIN'});
        });

        it('should reject a state-changing request without an origin', async () => {
            const response = await request(app).post('/test');

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INVALID_ORIGIN'});
        });
    });
});