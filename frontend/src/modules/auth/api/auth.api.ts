import {ApiError, getJson, postJson, postWithoutResponse} from '../../../shared/api/api-client';

const AUTH_ENDPOINT = '/api/auth';

export type Role = 'STUDENT' | 'TEACHER' | 'ADMIN';

export interface SessionUser {
    readonly userId: string;
    readonly username: string;
    readonly institutionId: string;
    readonly locale: 'es' | 'en';
    readonly roles: readonly Role[];
}

export interface LoginInput {
    readonly username: string;
    readonly password: string;
}

export type RegistrationIntent = 'STUDENT' | 'TEACHER_APPLICANT';

interface RegistrationFields {
    readonly username: string;
    readonly email: string;
    readonly password: string;
    readonly institutionId: string;
    readonly locale?: 'es' | 'en';
}

export type RegistrationInput = RegistrationFields & (
    {
        readonly registrationIntent: 'STUDENT';
        readonly academicIdentifier: string;
    } |
    {
        readonly registrationIntent: 'TEACHER_APPLICANT';
        readonly academicIdentifier?: string;
    }
);

export interface RegistrationInstitution {
    readonly id: string;
    readonly code: string;
    readonly name: string;
}

export interface EmailVerificationInput {
    readonly token: string;
    readonly password: string;
}

interface SessionResponse {
    readonly user: SessionUser;
}

// Retrieves the institutions available for public registration
export async function getRegistrationInstitutions(): Promise<RegistrationInstitution[]> {
    const response = await getJson<{institutions: RegistrationInstitution[]}>(
        `${AUTH_ENDPOINT}/institutions`
    );

    return response.institutions;
}

// Submits a new registration request
export async function register(input: RegistrationInput): Promise<void> {
    await postJson(`${AUTH_ENDPOINT}/register`, input);
}

// Confirms an email verification request
export async function verifyEmail(input: EmailVerificationInput): Promise<void> {
    await postJson(`${AUTH_ENDPOINT}/verify-email`, input);
}

// Requests a new email verification message
export async function resendVerificationEmail(input: LoginInput): Promise<void> {
    await postJson(`${AUTH_ENDPOINT}/resend-verification`, input);
}

// Authenticates the user and returns the session principal
export async function login(input: LoginInput): Promise<SessionUser> {
    const response = await postJson<SessionResponse>(
        `${AUTH_ENDPOINT}/login`, input
    );

    return response.user;
}

// Restores the existing authentication session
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

// Terminates the current authentication session
export async function logout(): Promise<void> {
    await postWithoutResponse(`${AUTH_ENDPOINT}/logout`);
}