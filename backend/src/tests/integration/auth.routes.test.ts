import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import request from 'supertest';

import {createApp} from '../../app.js';
import {RegistrationError, type RegistrationService} from '../../modules/auth/services/registration.service.js';
import {EmailVerificationError, type EmailVerificationService} from '../../modules/auth/services/email-verification.service.js';

// Injects mocked authentication services into the real Express application
const register = vi.fn<RegistrationService['register']>();
const verifyEmail = vi.fn<EmailVerificationService['verifyEmail']>();
const app = createApp({register}, {verifyEmail});

// Resets the mocked services before each test
beforeEach(() => {
    register.mockReset();
    verifyEmail.mockReset();
});

// Restores the original implementations of spied functions
afterEach(() => {
    vi.restoreAllMocks();
});

// Integration tests for the registration API using mocked services
describe('Registration API', () => {

    const endpoint = '/api/auth/register';

    // Example registration data used only for testing
    const registrationInput = {
        username: 'Wonder_User',
        email: 'Student@Example.com',
        password: 'ExamplePassword123!',
        institutionId: '11111111-1111-4111-8111-111111111111',
        academicIdentifier: 'uo123456'
    };

    const registeredUser = {
        id: '22222222-2222-4222-8222-222222222222',
        username: 'wonder_user',
        institutionId: registrationInput.institutionId,
        status: 'PENDING_VERIFICATION' as const,
        locale: 'es' as const
    };

    beforeEach(() => {
        register.mockResolvedValue(registeredUser);
    });

    describe('Successful registration', () => {

        it('should accept a valid registration request', async () => {
            const response = await request(app).post(endpoint).send(registrationInput);

            expect(response.status).toBe(202);
            expect(response.body).toEqual({code: 'REGISTRATION_REQUEST_ACCEPTED'});
            expect(register).toHaveBeenCalledTimes(1);
            expect(verifyEmail).not.toHaveBeenCalled();
        });

        it('should pass validated and normalized data to the registration service', async () => {
            const response = await request(app).post(endpoint).send(registrationInput);

            expect(response.status).toBe(202);
            expect(register).toHaveBeenCalledTimes(1);
            expect(register).toHaveBeenCalledWith({
                ...registrationInput,
                username: 'wonder_user',
                email: 'student@example.com',
                academicIdentifier: 'UO123456',
                locale: 'es'
            });
        });
    });

    describe('Request validation', () => {

        const invalidInputs = [
            {description: 'missing required fields', input: {}},
            {description: 'an invalid username', input: {...registrationInput, username: 'invalid username'}},
            {description: 'an invalid email', input: {...registrationInput, email: 'invalid-email'}},
            {description: 'an invalid password', input: {...registrationInput, password: 'short'}},
            {description: 'an invalid institution identifier', input: {...registrationInput, institutionId: 'invalid'}},
            {description: 'an unsupported locale', input: {...registrationInput, locale: 'invalid'}},
            {description: 'an unauthorized role', input: {...registrationInput, role: 'ADMIN'}}
        ];

        it.each(invalidInputs)('should reject a request containing $description', async ({input}) => {
            const response = await request(app).post(endpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).not.toHaveBeenCalled();
        });

        it('should reject a request without a body', async () => {
            const response = await request(app).post(endpoint);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).not.toHaveBeenCalled();
        });
    });

    describe('Registration errors', () => {

        it('should reject registration with a nonexistent institution', async () => {
            register.mockRejectedValueOnce(new RegistrationError('INSTITUTION_NOT_FOUND'));

            const response = await request(app).post(endpoint).send(registrationInput);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).toHaveBeenCalledTimes(1);
        });

        // Checks that API responses do not reveal whether an account exists
        it('should return the same response for new and existing accounts', async () => {
            const successfulResponse = await request(app).post(endpoint).send(registrationInput);

            register.mockRejectedValueOnce(new RegistrationError('USER_ALREADY_EXISTS'));

            const duplicateResponse = await request(app).post(endpoint).send(registrationInput);

            expect(successfulResponse.status).toBe(202);
            expect(duplicateResponse.status).toBe(successfulResponse.status);
            expect(duplicateResponse.body).toEqual(successfulResponse.body);
            expect(register).toHaveBeenCalledTimes(2);
        });

        it('should handle unexpected errors without exposing internal information', async () => {
            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
            const internalError = 'example-sensitive-error-details';

            register.mockRejectedValueOnce(new Error(internalError));

            const response = await request(app).post(endpoint).send(registrationInput);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(internalError);

            expect(errorLog).toHaveBeenCalledTimes(1);
            expect(errorLog).toHaveBeenCalledWith('Unexpected error while processing a request.');
        });
    });

    describe('Request body restrictions', () => {

        const invalidRequests = [
            {
                description: 'malformed JSON',
                contentType: 'application/json',
                body: '{"username":',
                status: 400,
                code: 'INVALID_JSON'
            },
            {
                description: 'an oversized request body',
                contentType: 'application/json',
                body: JSON.stringify({data: 'a'.repeat(16 * 1024)}),
                status: 413,
                code: 'REQUEST_BODY_TOO_LARGE'
            },
            {
                description: 'an unsupported charset',
                contentType: 'application/json; charset=iso-8859-1',
                body: JSON.stringify(registrationInput),
                status: 415,
                code: 'UNSUPPORTED_REQUEST_FORMAT'
            }
        ];

        it.each(invalidRequests)('should reject $description', async ({
            contentType, body, status, code
        }) => {
            const response = await request(app)
                .post(endpoint)
                .set('Content-Type', contentType)
                .send(body);

            expect(response.status).toBe(status);
            expect(response.body).toEqual({code});
            expect(register).not.toHaveBeenCalled();
        });

        it('should reject an unsupported content encoding', async () => {
            const response = await request(app)
                .post(endpoint)
                .set('Content-Type', 'application/json')
                .set('Content-Encoding', 'unsupported')
                .send(JSON.stringify(registrationInput));

            expect(response.status).toBe(415);
            expect(response.body).toEqual({code: 'UNSUPPORTED_REQUEST_FORMAT'});
            expect(register).not.toHaveBeenCalled();
        });
    });
});

// Integration tests for the email verification API using mocked services
describe('Email verification API', () => {

    const endpoint = '/api/auth/verify-email';

    // Example verification credentials used only for testing
    const verificationInput = {
        token: Buffer.alloc(32, 1).toString('base64url'),
        password: 'ExamplePassword123!'
    };

    beforeEach(() => {
        verifyEmail.mockResolvedValue(undefined);
    });

    describe('Successful verification', () => {

        it('should verify the email using the supplied token and password', async () => {
            const response = await request(app).post(endpoint).send(verificationInput);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({code: 'EMAIL_VERIFIED'});
            expect(verifyEmail).toHaveBeenCalledTimes(1);
            expect(verifyEmail).toHaveBeenCalledWith(
                verificationInput.token, verificationInput.password
            );
            expect(register).not.toHaveBeenCalled();
        });
    });

    describe('Request validation', () => {

        const invalidInputs = [
            {description: 'missing required fields', input: {}},
            {description: 'a missing token', input: {...verificationInput, token: undefined}},
            {description: 'a missing password', input: {...verificationInput, password: undefined}},
            {description: 'an invalid token', input: {...verificationInput, token: 'invalid'}},
            {description: 'an empty password', input: {...verificationInput, password: ''}},
            {description: 'an oversized password', input: {...verificationInput, password: 'a'.repeat(1025)}},
            {description: 'a non-string token', input: {...verificationInput, token: 123}},
            {description: 'an unexpected user identifier', input: {...verificationInput, userId: 'example-user'}}
        ];

        it.each(invalidInputs)('should reject a request containing $description', async ({input}) => {
            const response = await request(app).post(endpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_VERIFICATION_REQUEST'});
            expect(verifyEmail).not.toHaveBeenCalled();
        });

        it('should reject a request without a body', async () => {
            const response = await request(app).post(endpoint);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_VERIFICATION_REQUEST'});
            expect(verifyEmail).not.toHaveBeenCalled();
        });

        // Email verification must require an explicit POST request
        it('should not verify an email through a GET request', async () => {
            const response = await request(app).get(endpoint);

            expect(response.status).toBe(404);
            expect(verifyEmail).not.toHaveBeenCalled();
        });
    });

    describe('Verification errors', () => {

        it('should return a generic response for an invalid verification request', async () => {
            verifyEmail.mockRejectedValueOnce(
                new EmailVerificationError('INVALID_VERIFICATION_REQUEST')
            );

            const response = await request(app).post(endpoint).send(verificationInput);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_VERIFICATION_REQUEST'});
            expect(verifyEmail).toHaveBeenCalledTimes(1);
        });

        const unexpectedErrors = [
            {
                description: 'an unexpected verification error code',
                error: new EmailVerificationError('VERIFICATION_NOT_AVAILABLE')
            },
            {
                description: 'an internal server error',
                error: new Error('Example confidential error details')
            }
        ];

        it.each(unexpectedErrors)('should handle $description without exposing internal information', async ({error}) => {
            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

            verifyEmail.mockRejectedValueOnce(error);

            const response = await request(app).post(endpoint).send(verificationInput);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(error.message);
            expect(errorLog).toHaveBeenCalledTimes(1);
            expect(errorLog).toHaveBeenCalledWith('Unexpected error while processing a request.');
        });
    });
});