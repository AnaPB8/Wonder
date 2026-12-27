import {
    ApiError,
    getJson,
    postJson,
    postWithoutResponse
} from '../../../shared/api/api-client';

const AUTH_ENDPOINT = '/api/auth';

export interface SessionUser {
    readonly userId: string;
    readonly username: string;
    readonly institutionId: string;
    readonly locale: 'es' | 'en';
}

export interface LoginInput {
    readonly username: string;
    readonly password: string;
}

export interface RegistrationInput {
    readonly username: string;
    readonly email: string;
    readonly password: string;
    readonly institutionId: string;
    readonly academicIdentifier?: string;
    readonly locale?: 'es' | 'en';
}

export interface EmailVerificationInput {
    readonly token: string;
    readonly password: string;
}

interface SessionResponse {
    readonly user: SessionUser;
}

// Registers a new user account
export async function register(input: RegistrationInput): Promise<void> {

    await postJson<{code: 'REGISTRATION_REQUEST_ACCEPTED'}>(
        `${AUTH_ENDPOINT}/register`,
        input
    );
}

// Verifies the user's email and activates the account
export async function verifyEmail(input: EmailVerificationInput): Promise<void> {

    await postJson<{code: 'EMAIL_VERIFIED'}>(
        `${AUTH_ENDPOINT}/verify-email`,
        input
    );
}

// Requests a new email verification link
export async function resendVerificationEmail(input: LoginInput): Promise<void> {

    await postJson<{code: 'VERIFICATION_RESEND_REQUEST_ACCEPTED'}>(
        `${AUTH_ENDPOINT}/resend-verification`,
        input
    );
}

// Authenticates the user and returns the session user information
export async function login(input: LoginInput): Promise<SessionUser> {

    const response = await postJson<SessionResponse>(
        `${AUTH_ENDPOINT}/login`,
        input
    );

    return response.user;
}

// Retrieves the current authenticated user
export async function getSession(): Promise<SessionUser | null> {

    try {
        const response = await getJson<SessionResponse>(
            `${AUTH_ENDPOINT}/session`
        );

        return response.user;
    } catch (error) {
        if (error instanceof ApiError
            && error.status === 401
            && error.code === 'AUTHENTICATION_REQUIRED') {
            return null;
        }

        throw error;
    }
}

// Revokes the current authentication session
export async function logout(): Promise<void> {
    await postWithoutResponse(`${AUTH_ENDPOINT}/logout`);
}