import {describe, it, expect} from 'vitest';

import {ApiError} from '../../../shared/api/api-client';
import {getAuthErrorMessage} from '../../../modules/auth/utils/auth-errors';

describe('Authentication error messages', () => {

    it.each([
        {status: 400, code: 'INVALID_REGISTRATION_INPUT', expected: 'invalidInput'},
        {status: 400, code: 'INVALID_LOGIN_INPUT', expected: 'invalidInput'},
        {status: 400, code: 'INVALID_RESEND_INPUT', expected: 'invalidInput'},
        {status: 401, code: 'INVALID_CREDENTIALS', expected: 'invalidCredentials'},
        {status: 403, code: 'EMAIL_VERIFICATION_REQUIRED', expected: 'verificationRequired'},
        {status: 400, code: 'INVALID_VERIFICATION_REQUEST', expected: 'invalidVerification'},
        {status: 429, code: 'TOO_MANY_REQUESTS', expected: 'tooManyRequests'}
    ])('should map $code to $expected', ({status, code, expected}) => {

        expect(getAuthErrorMessage(
            new ApiError(status, code),
            'loginFailed'
        )).toBe(expected);
    });

    it.each([
        new ApiError(500, 'UNKNOWN_ERROR'),
        new Error('Example unexpected error'),
        'Unexpected error',
        null,
        undefined,
        {code: 'INVALID_CREDENTIALS'}
    ])('should use the fallback for an unrecognized error', error => {

        expect(getAuthErrorMessage(error, 'registrationFailed'))
            .toBe('registrationFailed');
    });

    it('should respect the fallback supplied by the caller', () => {
        const error = new ApiError(500, 'UNKNOWN_ERROR');

        expect(getAuthErrorMessage(error, 'loginFailed')).toBe('loginFailed');
        expect(getAuthErrorMessage(error, 'resendFailed')).toBe('resendFailed');
    });
});