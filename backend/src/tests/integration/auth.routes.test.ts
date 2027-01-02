import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {type Express} from 'express';
import request from 'supertest';

import {createApp} from '../../app.js';
import {RegistrationError} from '../../modules/auth/services/registration.service.js';
import {EmailVerificationError} from '../../modules/auth/services/email-verification.service.js';
import {applicationUrl, createMockAuthDependencies} from './helpers/auth-app.js';

// Creates mocked authentication services for the real Express application
const dependencies = createMockAuthDependencies();

const {register, listInstitutions} = dependencies.registrationService;
const {verifyEmail} = dependencies.emailVerificationService;
const {resendVerificationEmail} = dependencies.emailVerificationResendService;

let app: Express;

// Resets the mocked services and creates independent rate limiters before each test
beforeEach(() => {
    register.mockReset();
    listInstitutions.mockReset();
    verifyEmail.mockReset();
    resendVerificationEmail.mockReset();

    app = createApp(dependencies, applicationUrl);
});

// Restores the original implementations of spied functions
afterEach(() => {
    vi.restoreAllMocks();
});

// Creates POST requests from the trusted application origin
function post(endpoint: string) {
    return request(app)
        .post(endpoint)
        .set('Origin', applicationUrl);
}

// Integration tests for the registration institutions API using mocked services
describe('Registration institutions API', () => {

    const endpoint = '/api/auth/institutions';

    // Example institution data used only for testing
    const institutions = [
        {
            id: '11111111-1111-4111-8111-111111111111',
            code: 'EXAMPLE',
            name: 'Example University'
        }
    ];

    beforeEach(() => {
        listInstitutions.mockResolvedValue(institutions);
    });

    it('should return the institutions available for registration', async () => {
        const response = await request(app).get(endpoint);

        expect(response.status).toBe(200);
        expect(response.body).toEqual({institutions});
        expect(listInstitutions).toHaveBeenCalledTimes(1);
        expect(register).not.toHaveBeenCalled();
        expect(verifyEmail).not.toHaveBeenCalled();
        expect(resendVerificationEmail).not.toHaveBeenCalled();
    });

    it('should return an empty list when no institutions are available', async () => {
        listInstitutions.mockResolvedValueOnce([]);

        const response = await request(app).get(endpoint);

        expect(response.status).toBe(200);
        expect(response.body).toEqual({institutions: []});
        expect(listInstitutions).toHaveBeenCalledTimes(1);
    });

    it('should handle unexpected errors without exposing internal information', async () => {
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
        const internalError = 'example-sensitive-error-details';

        listInstitutions.mockRejectedValueOnce(new Error(internalError));

        const response = await request(app).get(endpoint);

        expect(response.status).toBe(500);
        expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
        expect(response.text).not.toContain(internalError);
        expect(errorLog).toHaveBeenCalledTimes(1);
        expect(errorLog).toHaveBeenCalledWith('Unexpected error while processing a request.');
    });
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
        registrationIntent: 'STUDENT',
        academicIdentifier: 'uo123456'
    };

    const registeredUser = {
        id: '22222222-2222-4222-8222-222222222222',
        username: registrationInput.username,
        institutionId: registrationInput.institutionId,
        status: 'PENDING_VERIFICATION' as const,
        locale: 'es' as const
    };

    beforeEach(() => {
        register.mockResolvedValue(registeredUser);
    });

    describe('Successful registration', () => {

        it('should accept a valid registration request', async () => {
            const response = await post(endpoint).send(registrationInput);

            expect(response.status).toBe(202);
            expect(response.body).toEqual({code: 'REGISTRATION_REQUEST_ACCEPTED'});
            expect(register).toHaveBeenCalledTimes(1);
            expect(verifyEmail).not.toHaveBeenCalled();
            expect(resendVerificationEmail).not.toHaveBeenCalled();
        });

        it('should accept a teacher applicant without an academic identifier', async () => {
            const input = {
                ...registrationInput,
                registrationIntent: 'TEACHER_APPLICANT',
                academicIdentifier: undefined
            };

            const response = await post(endpoint).send(input);

            expect(response.status).toBe(202);
            expect(response.body).toEqual({code: 'REGISTRATION_REQUEST_ACCEPTED'});
            expect(register).toHaveBeenCalledTimes(1);
            expect(register).toHaveBeenCalledWith({
                username: 'Wonder_User',
                email: 'student@example.com',
                password: input.password,
                institutionId: input.institutionId,
                registrationIntent: 'TEACHER_APPLICANT',
                locale: 'es'
            });
        });

        it('should pass validated data with the original username casing to the registration service', async () => {
            const response = await post(endpoint).send(registrationInput);

            expect(response.status).toBe(202);
            expect(register).toHaveBeenCalledTimes(1);
            expect(register).toHaveBeenCalledWith({
                ...registrationInput,
                username: 'Wonder_User',
                email: 'student@example.com',
                academicIdentifier: 'UO123456',
                locale: 'es'
            });
        });
    });

    describe('Request validation', () => {

        const invalidInputs = [
            {description: 'missing required fields', input: {}},
            {description: 'a missing registration intent', input: {...registrationInput, registrationIntent: undefined}},
            {description: 'a missing student academic identifier', input: {...registrationInput, academicIdentifier: undefined}},
            {description: 'an empty student academic identifier', input: {...registrationInput, academicIdentifier: '   '}},
            {description: 'an unauthorized teacher registration intent', input: {...registrationInput, registrationIntent: 'TEACHER'}},
            {description: 'an unauthorized admin registration intent', input: {...registrationInput, registrationIntent: 'ADMIN'}},
            {description: 'an invalid username', input: {...registrationInput, username: 'invalid username'}},
            {description: 'an invalid email', input: {...registrationInput, email: 'invalid-email'}},
            {description: 'an invalid password', input: {...registrationInput, password: 'short'}},
            {description: 'an invalid institution identifier', input: {...registrationInput, institutionId: 'invalid'}},
            {description: 'an unsupported locale', input: {...registrationInput, locale: 'invalid'}},
            {description: 'an unauthorized role', input: {...registrationInput, role: 'ADMIN'}}
        ];

        it.each(invalidInputs)('should reject a request containing $description', async ({input}) => {
            const response = await post(endpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).not.toHaveBeenCalled();
        });

        it('should reject a request without a body', async () => {
            const response = await post(endpoint);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).not.toHaveBeenCalled();
        });
    });

    describe('Registration errors', () => {

        it('should reject registration with a nonexistent institution', async () => {
            register.mockRejectedValueOnce(new RegistrationError('INSTITUTION_NOT_FOUND'));

            const response = await post(endpoint).send(registrationInput);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_REGISTRATION_INPUT'});
            expect(register).toHaveBeenCalledTimes(1);
        });

        // Checks that API responses do not reveal whether an account exists
        it('should return the same response for new and existing accounts', async () => {
            const successfulResponse = await post(endpoint).send(registrationInput);
            register.mockRejectedValueOnce(new RegistrationError('USER_ALREADY_EXISTS'));
            const duplicateResponse = await post(endpoint).send(registrationInput);

            expect(successfulResponse.status).toBe(202);
            expect(duplicateResponse.status).toBe(successfulResponse.status);
            expect(duplicateResponse.body).toEqual(successfulResponse.body);
            expect(register).toHaveBeenCalledTimes(2);
        });

        it('should handle unexpected errors without exposing internal information', async () => {
            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
            const internalError = 'example-sensitive-error-details';

            register.mockRejectedValueOnce(new Error(internalError));

            const response = await post(endpoint).send(registrationInput);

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
            const response = await post(endpoint)
                .set('Content-Type', contentType)
                .send(body);

            expect(response.status).toBe(status);
            expect(response.body).toEqual({code});
            expect(register).not.toHaveBeenCalled();
        });

        it('should reject an unsupported content encoding', async () => {
            const response = await post(endpoint)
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
            const response = await post(endpoint).send(verificationInput);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({code: 'EMAIL_VERIFIED'});
            expect(verifyEmail).toHaveBeenCalledTimes(1);
            expect(verifyEmail).toHaveBeenCalledWith(
                verificationInput.token, verificationInput.password
            );
            expect(register).not.toHaveBeenCalled();
            expect(resendVerificationEmail).not.toHaveBeenCalled();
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
            const response = await post(endpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_VERIFICATION_REQUEST'});
            expect(verifyEmail).not.toHaveBeenCalled();
        });

        it('should reject a request without a body', async () => {
            const response = await post(endpoint);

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

            const response = await post(endpoint).send(verificationInput);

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

            const response = await post(endpoint).send(verificationInput);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(error.message);
            expect(errorLog).toHaveBeenCalledTimes(1);
            expect(errorLog).toHaveBeenCalledWith('Unexpected error while processing a request.');
        });
    });
});

// Integration tests for the email verification resend API using mocked services
describe('Email verification resend API', () => {

    const endpoint = '/api/auth/resend-verification';

    // Example credentials used only for testing
    const resendInput = {
        username: 'Wonder_User',
        password: 'ExamplePassword123!'
    };

    beforeEach(() => {
        resendVerificationEmail.mockResolvedValue(undefined);
    });

    describe('Successful requests', () => {

        it('should accept a valid resend request', async () => {
            const response = await post(endpoint).send(resendInput);

            expect(response.status).toBe(202);
            expect(response.body).toEqual({code: 'VERIFICATION_RESEND_REQUEST_ACCEPTED'});
            expect(resendVerificationEmail).toHaveBeenCalledTimes(1);
            expect(resendVerificationEmail).toHaveBeenCalledWith(
                'wonder_user', resendInput.password
            );
            expect(register).not.toHaveBeenCalled();
            expect(verifyEmail).not.toHaveBeenCalled();
        });
    });

    describe('Request validation', () => {

        const invalidInputs = [
            {description: 'missing required fields', input: {}},
            {description: 'a missing username', input: {...resendInput, username: undefined}},
            {description: 'a missing password', input: {...resendInput, password: undefined}},
            {description: 'an invalid username', input: {...resendInput, username: 'invalid username'}},
            {description: 'an empty password', input: {...resendInput, password: ''}},
            {description: 'an oversized password', input: {...resendInput, password: 'a'.repeat(1025)}},
            {description: 'an unexpected email address', input: {...resendInput, email: 'student@example.com'}},
            {description: 'an unexpected user identifier', input: {...resendInput, userId: 'example-user'}},
            {description: 'an unauthorized role', input: {...resendInput, role: 'ADMIN'}}
        ];

        it.each(invalidInputs)('should reject a request containing $description', async ({input}) => {
            const response = await post(endpoint).send(input);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_RESEND_INPUT'});
            expect(resendVerificationEmail).not.toHaveBeenCalled();
        });

        it('should reject a request without a body', async () => {
            const response = await post(endpoint);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_RESEND_INPUT'});
            expect(resendVerificationEmail).not.toHaveBeenCalled();
        });

        // Resend requests must require an explicit POST request
        it('should not resend a verification email through a GET request', async () => {
            const response = await request(app).get(endpoint);

            expect(response.status).toBe(404);
            expect(resendVerificationEmail).not.toHaveBeenCalled();
        });
    });

    describe('Resend errors', () => {

        it('should handle unexpected errors without exposing internal information', async () => {
            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
            const internalError = 'example-sensitive-error-details';

            resendVerificationEmail.mockRejectedValueOnce(new Error(internalError));

            const response = await post(endpoint).send(resendInput);

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(internalError);
            expect(errorLog).toHaveBeenCalledTimes(1);
            expect(errorLog).toHaveBeenCalledWith('Unexpected error while processing a request.');
        });
    });
});