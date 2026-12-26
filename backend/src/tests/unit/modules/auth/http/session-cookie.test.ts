import {describe, it, expect, vi, beforeEach} from 'vitest';
import {type Request, type Response} from 'express';

import {SessionCookie} from '../../../../../modules/auth/http/session-cookie.js';

// Unit tests for authentication session cookie management
describe('Session cookie', () => {

    const token = Buffer.alloc(32, 1).toString('base64url');
    const expiresAt = new Date('2026-12-26T20:00:00.000Z');

    const response = {
        cookie: vi.fn(),
        clearCookie: vi.fn()
    };

    const request = {
        get: vi.fn()
    };

    const res = response as unknown as Response;
    const req = request as unknown as Request;

    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe('Cookie configuration', () => {

        const configurations = [
            {
                url: 'https://wonder.example',
                allowInsecureLocalHttp: false,
                secure: true,
                name: '__Host-wonder_session'
            },
            ...[
                'http://localhost:5173',
                'http://127.0.0.1:5173',
                'http://[::1]:5173'
            ].map(url => ({
                url,
                allowInsecureLocalHttp: true,
                secure: false,
                name: 'wonder_session'
            }))
        ];

        it.each(configurations)('should manage session cookies for $url', ({
            url, allowInsecureLocalHttp, secure, name
        }) => {
            const cookie = new SessionCookie(url, allowInsecureLocalHttp);

            const options = {
                httpOnly: true,
                secure,
                sameSite: 'lax',
                path: '/'
            };

            cookie.set(res, token, expiresAt);

            expect(response.cookie).toHaveBeenCalledWith(name, token, {
                ...options,
                expires: expiresAt
            });

            request.get.mockReturnValueOnce(`other=value; ${name}=${token}`);

            expect(cookie.read(req)).toBe(token);
            expect(request.get).toHaveBeenCalledWith('Cookie');

            cookie.clear(res);

            expect(response.clearCookie).toHaveBeenCalledWith(name, options);
        });
    });

    describe('Application URL validation', () => {

        const invalidUrls = [
            {url: 'invalid-url', allowInsecureLocalHttp: false},
            {url: 'http://localhost:5173', allowInsecureLocalHttp: false},
            {url: 'http://wonder.example', allowInsecureLocalHttp: true},
            {url: 'http://localhost.example.com', allowInsecureLocalHttp: true},
            {url: 'ftp://wonder.example', allowInsecureLocalHttp: false},
            {url: 'https://user:password@wonder.example', allowInsecureLocalHttp: false},
            {url: 'https://wonder.example/app', allowInsecureLocalHttp: false},
            {url: 'https://wonder.example?example=value', allowInsecureLocalHttp: false},
            {url: 'https://wonder.example#example', allowInsecureLocalHttp: false}
        ];

        it.each(invalidUrls)('should reject the application URL $url', ({url, allowInsecureLocalHttp}) => {
            expect(() => new SessionCookie(url, allowInsecureLocalHttp))
                .toThrow(new Error('Invalid application URL'));
        });
    });

    describe('Missing session cookies', () => {

        it.each([
            {description: 'a missing cookie header', header: undefined},
            {description: 'an unrelated cookie', header: 'example=value'},
            {description: 'a development cookie in HTTPS mode', header: `wonder_session=${token}`}
        ])('should return null for $description', ({header}) => {
            const cookie = new SessionCookie('https://wonder.example');

            request.get.mockReturnValueOnce(header);

            expect(cookie.read(req)).toBeNull();
        });
    });
});