import {describe, it, expect, vi, beforeEach} from 'vitest';
import {type Express} from 'express';
import request from 'supertest';

import {createApp} from '../../app.js';
import {type RegistrationService} from '../../modules/auth/services/registration.service.js';
import {type EmailVerificationService} from '../../modules/auth/services/email-verification.service.js';
import {type EmailVerificationResendService} from '../../modules/auth/services/email-verification-resend.service.js';

// Integration tests for authentication rate limiting policies
describe('Authentication rate limiting', () => {

    const IP_LIMIT = 60;
    const IDENTIFIER_LIMIT = 5;

    // Example authentication data used only for testing
    const registrationInput = {
        username: 'Wonder_User',
        email: 'student@example.com',
        password: 'ExamplePassword123!',
        institutionId: '11111111-1111-4111-8111-111111111111'
    };

    const verificationInput = {
        token: Buffer.alloc(32, 1).toString('base64url'),
        password: registrationInput.password
    };

    const resendInput = {
        username: registrationInput.username,
        password: registrationInput.password
    };

    const registeredUser = {
        id: '22222222-2222-4222-8222-222222222222',
        username: 'wonder_user',
        institutionId: registrationInput.institutionId,
        status: 'PENDING_VERIFICATION' as const,
        locale: 'es' as const
    };

    const register = vi.fn<RegistrationService['register']>();
    const verifyEmail = vi.fn<EmailVerificationService['verifyEmail']>();
    const resendVerificationEmail = vi.fn<EmailVerificationResendService['resendVerificationEmail']>();

    let app: Express;

    beforeEach(() => {
        register.mockReset();
        verifyEmail.mockReset();
        resendVerificationEmail.mockReset();

        register.mockResolvedValue(registeredUser);
        verifyEmail.mockResolvedValue(undefined);
        resendVerificationEmail.mockResolvedValue(undefined);

        // Creates independent rate limiters for each test
        app = createApp({register}, {verifyEmail}, {resendVerificationEmail});
    });

    describe('IP-based rate limiting', () => {

        const endpointCases = [
            {
                endpoint: '/api/auth/register',
                input: registrationInput,
                code: 'INVALID_REGISTRATION_INPUT'
            },
            {
                endpoint: '/api/auth/verify-email',
                input: verificationInput,
                code: 'INVALID_VERIFICATION_REQUEST'
            },
            {
                endpoint: '/api/auth/resend-verification',
                input: resendInput,
                code: 'INVALID_RESEND_INPUT'
            }
        ];

        it.each(endpointCases)('should enforce the IP limit for $endpoint', async ({endpoint, input, code}) => {

            // Invalid inputs must also count towards the IP limit
            for (let i = 0; i < IP_LIMIT; i++) {
                const response = await request(app).post(endpoint).send({});

                expect(response.status).toBe(400);
                expect(response.body).toEqual({code});
            }

            // Even a valid request must be blocked once the limit is reached
            const response = await request(app).post(endpoint).send(input);

            expect(response.status).toBe(429);
            expect(response.body).toEqual({code: 'TOO_MANY_REQUESTS'});

            expect(register).not.toHaveBeenCalled();
            expect(verifyEmail).not.toHaveBeenCalled();
            expect(resendVerificationEmail).not.toHaveBeenCalled();
        });

        it('should maintain independent IP limits for different endpoints', async () => {
            for (let i = 0; i < IP_LIMIT; i++) {
                await request(app).post('/api/auth/register').send({});
            }

            const registrationResponse = await request(app)
                .post('/api/auth/register')
                .send(registrationInput);

            const verificationResponse = await request(app)
                .post('/api/auth/verify-email')
                .send(verificationInput);

            const resendResponse = await request(app)
                .post('/api/auth/resend-verification')
                .send(resendInput);

            expect(registrationResponse.status).toBe(429);
            expect(verificationResponse.status).toBe(200);
            expect(resendResponse.status).toBe(202);

            expect(register).not.toHaveBeenCalled();
            expect(verifyEmail).toHaveBeenCalledTimes(1);
            expect(resendVerificationEmail).toHaveBeenCalledTimes(1);
        });
    });

    describe('Identifier-based rate limiting', () => {

        it('should enforce the limit for each verification token', async () => {
            const endpoint = '/api/auth/verify-email';

            for (let i = 0; i < IDENTIFIER_LIMIT; i++) {
                const response = await request(app).post(endpoint).send(verificationInput);

                expect(response.status).toBe(200);
            }

            const blockedResponse = await request(app).post(endpoint).send(verificationInput);

            expect(blockedResponse.status).toBe(429);
            expect(blockedResponse.body).toEqual({code: 'TOO_MANY_REQUESTS'});
            expect(verifyEmail).toHaveBeenCalledTimes(IDENTIFIER_LIMIT);

            // A different token has an independent limit
            const allowedResponse = await request(app).post(endpoint).send({
                ...verificationInput,
                token: Buffer.alloc(32, 2).toString('base64url')
            });

            expect(allowedResponse.status).toBe(200);
            expect(verifyEmail).toHaveBeenCalledTimes(IDENTIFIER_LIMIT + 1);
        });

        it('should enforce the same limit for equivalent usernames', async () => {
            const endpoint = '/api/auth/resend-verification';

            const usernames = [
                'Wonder_User',
                'wonder_user',
                'WONDER_USER',
                ' wonder_user ',
                'Wonder_USER'
            ];

            // All equivalent usernames must share the same counter
            for (const username of usernames) {
                const response = await request(app).post(endpoint).send({
                    ...resendInput,
                    username
                });

                expect(response.status).toBe(202);
            }

            const blockedResponse = await request(app).post(endpoint).send(resendInput);

            expect(blockedResponse.status).toBe(429);
            expect(blockedResponse.body).toEqual({code: 'TOO_MANY_REQUESTS'});
            expect(resendVerificationEmail).toHaveBeenCalledTimes(IDENTIFIER_LIMIT);

            // A different username has an independent limit
            const allowedResponse = await request(app).post(endpoint).send({
                ...resendInput,
                username: 'another_user'
            });

            expect(allowedResponse.status).toBe(202);
            expect(resendVerificationEmail).toHaveBeenCalledTimes(IDENTIFIER_LIMIT + 1);
        });

        const invalidCredentialCases = [
            {
                endpoint: '/api/auth/verify-email',
                input: verificationInput,
                successStatus: 200
            },
            {
                endpoint: '/api/auth/resend-verification',
                input: resendInput,
                successStatus: 202
            }
        ];

        it.each(invalidCredentialCases)('should not consume the identifier limit for invalid input at $endpoint', async ({
            endpoint, input, successStatus
        }) => {

            for (let i = 0; i <= IDENTIFIER_LIMIT; i++) {
                const response = await request(app).post(endpoint).send({
                    ...input,
                    password: ''
                });

                expect(response.status).toBe(400);
            }

            expect(verifyEmail).not.toHaveBeenCalled();
            expect(resendVerificationEmail).not.toHaveBeenCalled();

            for (let i = 0; i < IDENTIFIER_LIMIT; i++) {
                const response = await request(app).post(endpoint).send(input);

                expect(response.status).toBe(successStatus);
            }

            const response = await request(app).post(endpoint).send(input);

            expect(response.status).toBe(429);
            expect(response.body).toEqual({code: 'TOO_MANY_REQUESTS'});
        });
    });
});