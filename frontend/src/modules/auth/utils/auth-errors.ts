import {ApiError} from '../../../shared/api/api-client';
import {type Messages} from '../../../shared/i18n/messages';

type ErrorMessage = keyof Messages['errors'];

// Maps authentication errors to translation keys
export function getAuthErrorMessage(error: unknown, fallback: ErrorMessage): ErrorMessage {

    if (!(error instanceof ApiError)) {
        return fallback;
    }

    switch (error.code) {
        case 'INVALID_REGISTRATION_INPUT':
        case 'INVALID_LOGIN_INPUT':
        case 'INVALID_RESEND_INPUT':
            return 'invalidInput';

        case 'INVALID_CREDENTIALS':
            return 'invalidCredentials';

        case 'EMAIL_VERIFICATION_REQUIRED':
            return 'verificationRequired';

        case 'INVALID_VERIFICATION_REQUEST':
            return 'invalidVerification';

        case 'TOO_MANY_REQUESTS':
            return 'tooManyRequests';

        default:
            return fallback;
    }
}