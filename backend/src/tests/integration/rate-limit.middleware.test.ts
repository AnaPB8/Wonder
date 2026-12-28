import {describe, it, expect, vi, afterEach} from 'vitest';
import express, {type Express, type Request, type RequestHandler} from 'express';
import request from 'supertest';

import {createRateLimiter} from '../../shared/middleware/rate-limit.middleware.js';

// Integration tests for the rate limiting middleware
describe('Rate limiting middleware', () => {

    const config = {
        identifier: 'test-policy',
        windowMs: 60 * 1000,
        limit: 2
    };

    // Creates an isolated application with the supplied rate limiter
    function createTestApp(limiter: RequestHandler): Express {

        const app = express();

        app.get('/test', limiter, (_req, res) => {
            res.sendStatus(204);
        });

        return app;
    }

    // Retrieves an artificial identifier used only for testing
    function getIdentifier(req: Request): string | undefined {
        return req.get('X-Test-Identifier');
    }

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('IP-based rate limiting', () => {

        it('should allow requests up to the configured limit', async () => {
            const app = createTestApp(createRateLimiter(config));

            for (let i = 0; i < config.limit; i++) {
                const response = await request(app).get('/test');

                expect(response.status).toBe(204);
            }
        });

        it('should reject requests exceeding the configured limit', async () => {
            const app = createTestApp(createRateLimiter(config));

            for (let i = 0; i < config.limit; i++) {
                await request(app).get('/test');
            }

            const response = await request(app).get('/test');

            expect(response.status).toBe(429);
            expect(response.body).toEqual({code: 'TOO_MANY_REQUESTS'});
            expect(response.headers['retry-after']).toMatch(/^\d+$/);
        });

        it('should allow requests again after the configured window', async () => {
            // Simulates the passage of time without delaying the test
            vi.useFakeTimers({toFake: ['Date']});

            const app = createTestApp(createRateLimiter(config));

            for (let i = 0; i < config.limit; i++) {
                await request(app).get('/test');
            }

            expect((await request(app).get('/test')).status).toBe(429);

            vi.setSystemTime(Date.now() + config.windowMs + 1);

            expect((await request(app).get('/test')).status).toBe(204);
        });

        it('should maintain independent counters for different rate limiters', async () => {
            const first = createTestApp(createRateLimiter(config));
            const second = createTestApp(createRateLimiter(config));

            for (let i = 0; i < config.limit; i++) {
                await request(first).get('/test');
            }

            expect((await request(first).get('/test')).status).toBe(429);
            expect((await request(second).get('/test')).status).toBe(204);
        });
    });

    describe('Identifier-based rate limiting', () => {

        it('should maintain independent counters for different identifiers', async () => {
            const app = createTestApp(createRateLimiter({...config, getIdentifier}));

            for (let i = 0; i < config.limit; i++) {
                const response = await request(app)
                    .get('/test')
                    .set('X-Test-Identifier', 'first');

                expect(response.status).toBe(204);
            }

            const blockedResponse = await request(app)
                .get('/test')
                .set('X-Test-Identifier', 'first');

            const allowedResponse = await request(app)
                .get('/test')
                .set('X-Test-Identifier', 'second');

            expect(blockedResponse.status).toBe(429);
            expect(allowedResponse.status).toBe(204);
        });

        it('should skip requests without an available identifier', async () => {
            const app = createTestApp(createRateLimiter({...config, getIdentifier}));

            for (let i = 0; i <= config.limit; i++) {
                const response = await request(app).get('/test');

                expect(response.status).toBe(204);
            }
        });
    });

    describe('Response headers', () => {

        it('should include rate limit headers without legacy headers', async () => {
            const app = createTestApp(createRateLimiter(config));

            const response = await request(app).get('/test');

            expect(response.headers['ratelimit']).toBeDefined();
            expect(response.headers['ratelimit-policy']).toBeDefined();
            expect(response.headers['x-ratelimit-limit']).toBeUndefined();
        });
    });
});