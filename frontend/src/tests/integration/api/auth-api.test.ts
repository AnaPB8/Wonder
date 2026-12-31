import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {
    getRegistrationInstitutions,
    getSession,
    login,
    logout,
    register,
    verifyEmail,
    resendVerificationEmail,
    type SessionUser,
    type RegistrationInput
} from '../../../modules/auth/api/auth.api';

import {ApiError} from '../../../shared/api/api-client';

const fetchMock = vi.fn<typeof fetch>();

const endpoint = '/api/auth';

const institution = {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'EXAMPLE',
    name: 'Example University'
};

const credentials = {
    username: 'wonder_user',
    password: 'ExamplePassword123!'
};

const user: SessionUser = {
    userId: '22222222-2222-4222-8222-222222222222',
    username: credentials.username,
    institutionId: institution.id,
    locale: 'es',
    roles: ['STUDENT', 'TEACHER']
};

const registration: RegistrationInput = {
    ...credentials,
    email: 'student@example.com',
    institutionId: institution.id,
    registrationIntent: 'TEACHER_APPLICANT'
};

const extendedRegistration: RegistrationInput = {
    ...registration,
    academicIdentifier: 'uo123456',
    locale: 'en'
};

const studentRegistration: RegistrationInput = {
    ...extendedRegistration,
    registrationIntent: 'STUDENT',
    academicIdentifier: 'uo123456'
};

const verification = {
    token: 'A'.repeat(43),
    password: credentials.password
};

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

// Simulates a JSON response from the authentication API
function mockResponse(body: object, status = 200) {
    fetchMock.mockResolvedValueOnce(new Response(
        JSON.stringify(body),
        {status}
    ));
}

// Verifies the authentication request contract
function expectRequest(route: string, method: 'GET' | 'POST', body?: object) {

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [path, options] = fetchMock.mock.calls[0] ?? [];

    expect(path).toBe(endpoint + route);
    expect(options?.method).toBe(method);
    expect(options?.credentials).toBe('same-origin');

    expect(options?.body).toBe(
        body === undefined ? undefined : JSON.stringify(body)
    );
}

describe('Authentication API', () => {

    describe('Institution retrieval', () => {

        it.each([
            {description: 'available institutions', institutions: [institution]},
            {description: 'an empty institution list', institutions: []}
        ])('should retrieve $description', async ({institutions}) => {

            mockResponse({institutions});

            await expect(getRegistrationInstitutions()).resolves.toEqual(institutions);

            expectRequest('/institutions', 'GET');
        });
    });

    describe('Authentication requests', () => {

        it.each([
            {
                description: 'login',
                route: '/login',
                method: 'POST' as const,
                body: credentials,
                execute: () => login(credentials)
            },
            {
                description: 'session restoration',
                route: '/session',
                method: 'GET' as const,
                body: undefined,
                execute: () => getSession()
            }
        ])('should retrieve the authenticated user through $description', async ({
            route, method, body, execute
        }) => {

            mockResponse({user});

            await expect(execute()).resolves.toEqual(user);

            expectRequest(route, method, body);
        });

        it.each([
            {
                description: 'teacher applicant registration',
                route: '/register',
                input: registration,
                status: 202,
                code: 'REGISTRATION_REQUEST_ACCEPTED',
                execute: () => register(registration)
            },
            {
                description: 'teacher applicant registration with optional fields',
                route: '/register',
                input: extendedRegistration,
                status: 202,
                code: 'REGISTRATION_REQUEST_ACCEPTED',
                execute: () => register(extendedRegistration)
            },
            {
                description: 'student registration',
                route: '/register',
                input: studentRegistration,
                status: 202,
                code: 'REGISTRATION_REQUEST_ACCEPTED',
                execute: () => register(studentRegistration)
            },
            {
                description: 'email verification',
                route: '/verify-email',
                input: verification,
                status: 200,
                code: 'EMAIL_VERIFIED',
                execute: () => verifyEmail(verification)
            },
            {
                description: 'verification resend',
                route: '/resend-verification',
                input: credentials,
                status: 202,
                code: 'VERIFICATION_RESEND_REQUEST_ACCEPTED',
                execute: () => resendVerificationEmail(credentials)
            }
        ])('should submit $description correctly', async ({
            route, input, status, code, execute
        }) => {

            mockResponse({code}, status);

            await expect(execute()).resolves.toBeUndefined();

            expectRequest(route, 'POST', input);
        });

        it('should terminate the session without requiring a response body', async () => {
            fetchMock.mockResolvedValueOnce(new Response(null, {status: 204}));

            await expect(logout()).resolves.toBeUndefined();

            expectRequest('/logout', 'POST');
        });
    });

    describe('Session error handling', () => {

        it('should return null when authentication is required', async () => {
            mockResponse({code: 'AUTHENTICATION_REQUIRED'}, 401);

            await expect(getSession()).resolves.toBeNull();

            expectRequest('/session', 'GET');
        });

        it.each([
            {status: 401, code: 'INVALID_CREDENTIALS'},
            {status: 403, code: 'AUTHENTICATION_REQUIRED'},
            {status: 500, code: 'INTERNAL_ERROR'}
        ])('should propagate unexpected session errors with status $status', async ({
            status, code
        }) => {

            mockResponse({code}, status);

            const request = getSession();

            await expect(request).rejects.toBeInstanceOf(ApiError);
            await expect(request).rejects.toMatchObject({status, code});
        });

        it('should propagate network failures during session restoration', async () => {
            const error = new TypeError('Example network failure');

            fetchMock.mockRejectedValueOnce(error);

            await expect(getSession()).rejects.toBe(error);
        });
    });
});