import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import express, {type Express} from 'express';
import request from 'supertest';

import {createApp} from '../../app.js';
import {LoginError} from '../../modules/auth/services/login.service.js';
import {type SessionPrincipal} from '../../modules/auth/services/session.service.js';
import {
    createRequireSession,
    requireFullAccess
} from '../../modules/auth/middleware/auth-session.middleware.js';
import {applicationUrl, createMockAuthDependencies} from './helpers/auth-app.js';

// Integration tests for authentication sessions using mocked services
describe('Authentication session API', () => {

    const loginEndpoint = '/api/auth/login';
    const logoutEndpoint = '/api/auth/logout';
    const sessionEndpoint = '/api/auth/session';

    const credentials = {
        username: 'Wonder_User',
        password: 'ExamplePassword123!'
    };

    // Example session tokens used only for testing
    const token = Buffer.alloc(32, 1).toString('base64url');
    const previousToken = Buffer.alloc(32, 2).toString('base64url');

    const cookieName = '__Host-wonder_session';
    const cookie = `${cookieName}=${token}`;

    const user: SessionPrincipal = {
        userId: '11111111-1111-4111-8111-111111111111',
        username: 'wonder_user',
        institutionId: '22222222-2222-4222-8222-222222222222',
        locale: 'es',
        access: 'FULL'
    };

    const expiresAt = new Date('2030-01-01T12:00:00.000Z');

    let dependencies: ReturnType<typeof createMockAuthDependencies>;
    let app: Express;

    beforeEach(() => {
        dependencies = createMockAuthDependencies();

        dependencies.loginService.login.mockResolvedValue({
            token,
            expiresAt,
            user
        });

        dependencies.sessionService.validateSession.mockResolvedValue(user);
        dependencies.sessionService.revokeSession.mockResolvedValue(undefined);

        app = createApp(dependencies, applicationUrl);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function post(endpoint: string) {
        return request(app)
            .post(endpoint)
            .set('Origin', applicationUrl);
    }

    describe('Successful login', () => {

        it.each(['FULL', 'RESTRICTED'] as const)(
            'should authenticate a user with %s access',
            async access => {
                const principal: SessionPrincipal = {...user, access};

                dependencies.loginService.login.mockResolvedValueOnce({
                    token,
                    expiresAt,
                    user: principal
                });

                const response = await post(loginEndpoint).send(credentials);

                expect(response.status).toBe(200);
                expect(response.body).toEqual({
                    code: 'LOGIN_SUCCESSFUL',
                    user: principal
                });

                expect(response.text).not.toContain(token);
                expect(response.headers['cache-control']).toBe('no-store');
            }
        );

        it('should pass normalized credentials to the login service', async () => {
            const response = await post(loginEndpoint).send(credentials);

            expect(response.status).toBe(200);
            expect(dependencies.loginService.login).toHaveBeenCalledTimes(1);
            expect(dependencies.loginService.login).toHaveBeenCalledWith({
                username: 'wonder_user',
                password: credentials.password
            });
        });

        it('should send the session token in a secure authentication cookie', async () => {
            const response = await post(loginEndpoint).send(credentials);

            const sessionCookie = response.headers['set-cookie']?.[0];

            expect(response.status).toBe(200);
            expect(sessionCookie).toContain(cookie);
            expect(sessionCookie).toContain('HttpOnly');
            expect(sessionCookie).toContain('Secure');
            expect(sessionCookie).toContain('SameSite=Lax');
            expect(sessionCookie).toContain('Path=/');
            expect(sessionCookie).toContain(`Expires=${expiresAt.toUTCString()}`);
            expect(sessionCookie).not.toContain('Domain=');
        });

        it('should revoke the previous session after successful authentication', async () => {
            const response = await post(loginEndpoint)
                .set('Cookie', `${cookieName}=${previousToken}`)
                .send(credentials);

            expect(response.status).toBe(200);
            expect(dependencies.sessionService.revokeSession)
                .toHaveBeenCalledTimes(1);
            expect(dependencies.sessionService.revokeSession)
                .toHaveBeenCalledWith(previousToken);
        });
    });

    describe('Login validation', () => {

        const invalidInputs = [
            {description: 'missing credentials', input: {}},
            {description: 'an invalid username', input: {...credentials, username: 'invalid username'}},
            {description: 'an invalid password', input: {...credentials, password: ''}},
            {description: 'an unauthorized role', input: {...credentials, role: 'ADMIN'}}
        ];

        it.each(invalidInputs)('should reject $description', async ({input}) => {
            const response = await post(loginEndpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_LOGIN_INPUT'});
            expect(dependencies.loginService.login).not.toHaveBeenCalled();
            expect(response.headers['set-cookie']).toBeUndefined();
        });
    });

    describe('Login errors', () => {

        const errors = [
            {code: 'INVALID_CREDENTIALS', status: 401},
            {code: 'EMAIL_VERIFICATION_REQUIRED', status: 403}
        ] as const;

        it.each(errors)('should handle $code', async ({code, status}) => {
            dependencies.loginService.login.mockRejectedValueOnce(
                new LoginError(code)
            );

            const response = await post(loginEndpoint)
                .set('Cookie', `${cookieName}=${previousToken}`)
                .send(credentials);

            expect(response.status).toBe(status);
            expect(response.body).toEqual({code});
            expect(response.headers['set-cookie']).toBeUndefined();
            expect(dependencies.sessionService.revokeSession)
                .not.toHaveBeenCalled();
        });

        it('should handle unexpected errors without exposing internal information', async () => {
            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
            const internalError = 'example-sensitive-error-details';

            dependencies.loginService.login.mockRejectedValueOnce(
                new Error(internalError)
            );

            const response = await post(loginEndpoint).send(credentials);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(internalError);
            expect(response.headers['set-cookie']).toBeUndefined();
            expect(errorLog).toHaveBeenCalledWith(
                'Unexpected error while processing a request.'
            );
        });
    });

    describe('Session retrieval', () => {

        it.each(['FULL', 'RESTRICTED'] as const)(
            'should retrieve a valid session with %s access',
            async access => {
                const principal: SessionPrincipal = {...user, access};

                dependencies.sessionService.validateSession.mockResolvedValueOnce(
                    principal
                );

                const response = await request(app)
                    .get(sessionEndpoint)
                    .set('Cookie', cookie);

                expect(response.status).toBe(200);
                expect(response.body).toEqual({
                    code: 'SESSION_VALID',
                    user: principal
                });

                expect(response.text).not.toContain(token);
                expect(response.headers['cache-control']).toBe('no-store');
                expect(dependencies.sessionService.validateSession)
                    .toHaveBeenCalledWith(token);
            }
        );

        it('should reject a request without an authentication cookie', async () => {
            const response = await request(app).get(sessionEndpoint);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
            expect(dependencies.sessionService.validateSession)
                .not.toHaveBeenCalled();
        });

        it('should reject an invalid session and clear its cookie', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(null);

            const response = await request(app)
                .get(sessionEndpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
            expect(response.headers['set-cookie']?.[0])
                .toContain(`${cookieName}=;`);
        });
    });

    describe('Logout', () => {

        it('should revoke the session and clear the authentication cookie', async () => {
            const response = await post(logoutEndpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(204);
            expect(response.text).toBe('');
            expect(dependencies.sessionService.revokeSession)
                .toHaveBeenCalledTimes(1);
            expect(dependencies.sessionService.revokeSession)
                .toHaveBeenCalledWith(token);

            const clearedCookie = response.headers['set-cookie']?.[0];

            expect(clearedCookie).toContain(`${cookieName}=;`);
            expect(clearedCookie).toContain('HttpOnly');
            expect(clearedCookie).toContain('Secure');
            expect(clearedCookie).toContain('Path=/');
        });

        it('should allow logout without an authentication cookie', async () => {
            const response = await post(logoutEndpoint);

            expect(response.status).toBe(204);
            expect(dependencies.sessionService.revokeSession)
                .not.toHaveBeenCalled();
        });

        it('should not report successful logout when session revocation fails', async () => {
            vi.spyOn(console, 'error').mockImplementation(() => {});

            dependencies.sessionService.revokeSession.mockRejectedValueOnce(
                new Error('Example database error')
            );

            const response = await post(logoutEndpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.headers['set-cookie']).toBeUndefined();
        });
    });

    describe('Origin protection', () => {

        const endpoints = [
            '/api/auth/register',
            '/api/auth/verify-email',
            '/api/auth/resend-verification',
            loginEndpoint,
            logoutEndpoint
        ];

        it.each(endpoints)(
            'should reject requests to %s from an untrusted origin',
            async endpoint => {
                const response = await request(app)
                    .post(endpoint)
                    .set('Origin', 'https://untrusted.example')
                    .set('Cookie', cookie)
                    .send(credentials);

                expect(response.status).toBe(403);
                expect(response.body).toEqual({code: 'INVALID_ORIGIN'});

                expect(dependencies.registrationService.register)
                    .not.toHaveBeenCalled();
                expect(dependencies.emailVerificationService.verifyEmail)
                    .not.toHaveBeenCalled();
                expect(dependencies.emailVerificationResendService.resendVerificationEmail)
                    .not.toHaveBeenCalled();
                expect(dependencies.loginService.login)
                    .not.toHaveBeenCalled();
                expect(dependencies.sessionService.revokeSession)
                    .not.toHaveBeenCalled();
            }
        );

        it('should reject a login request without an origin', async () => {
            const response = await request(app)
                .post(loginEndpoint)
                .send(credentials);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INVALID_ORIGIN'});
            expect(dependencies.loginService.login).not.toHaveBeenCalled();
        });
    });

    describe('Login rate limiting', () => {

        it('should limit login attempts for the same normalized username', async () => {
            dependencies.loginService.login.mockRejectedValue(
                new LoginError('INVALID_CREDENTIALS')
            );

            for (let attempt = 0; attempt < 10; attempt++) {
                const response = await post(loginEndpoint).send({
                    ...credentials,
                    username: attempt % 2 === 0 ? 'Wonder_User' : 'wonder_user'
                });

                expect(response.status).toBe(401);
            }

            const response = await post(loginEndpoint).send(credentials);

            expect(response.status).toBe(429);
            expect(response.body).toEqual({code: 'TOO_MANY_REQUESTS'});
            expect(dependencies.loginService.login)
                .toHaveBeenCalledTimes(10);
        });

        it('should limit login requests from the same IP address', async () => {
            dependencies.loginService.login.mockRejectedValue(
                new LoginError('INVALID_CREDENTIALS')
            );

            for (let attempt = 0; attempt < 60; attempt++) {
                const response = await post(loginEndpoint).send({
                    ...credentials,
                    username: `student_${attempt}`
                });

                expect(response.status).toBe(401);
            }

            const response = await post(loginEndpoint).send(credentials);

            expect(response.status).toBe(429);
            expect(response.body).toEqual({code: 'TOO_MANY_REQUESTS'});
            expect(dependencies.loginService.login)
                .toHaveBeenCalledTimes(60);
        });
    });

    describe('Full access authorization', () => {

        const endpoint = '/protected';

        function createProtectedApp(): Express {
            const protectedApp = express();

            protectedApp.get(
                endpoint,
                createRequireSession(
                    dependencies.sessionService,
                    dependencies.sessionCookie
                ),
                requireFullAccess,
                (_req, res) => {
                    res.status(200).json({code: 'ACCESS_GRANTED'});
                }
            );

            return protectedApp;
        }

        it('should allow authenticated users with full access', async () => {
            const response = await request(createProtectedApp())
                .get(endpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({code: 'ACCESS_GRANTED'});
        });

        it('should reject authenticated users with restricted access', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce({
                ...user,
                access: 'RESTRICTED'
            });

            const response = await request(createProtectedApp())
                .get(endpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'FULL_ACCESS_REQUIRED'});
        });

        it('should reject unauthenticated users', async () => {
            const response = await request(createProtectedApp()).get(endpoint);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });

        it('should reject requests without an authenticated principal', async () => {
            const protectedApp = express();

            protectedApp.get(endpoint, requireFullAccess, (_req, res) => {
                res.status(200).end();
            });

            const response = await request(protectedApp).get(endpoint);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });
    });
});