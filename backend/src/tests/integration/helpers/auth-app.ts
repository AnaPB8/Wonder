import {vi} from 'vitest';

import {type RegistrationService} from '../../../modules/auth/services/registration.service.js';
import {type EmailVerificationService} from '../../../modules/auth/services/email-verification.service.js';
import {type EmailVerificationResendService} from '../../../modules/auth/services/email-verification-resend.service.js';
import {type LoginService} from '../../../modules/auth/services/login.service.js';
import {type SessionService} from '../../../modules/auth/services/session.service.js';
import {SessionCookie} from '../../../modules/auth/http/session-cookie.js';
import {type TeacherRoleRequestService} from '../../../modules/roles/services/teacher-role-request.service.js';

export const applicationUrl = 'https://wonder.example';

// Creates independent mocked application dependencies for integration tests
export function createMockAuthDependencies() {

    return {
        registrationService: {
            register: vi.fn<RegistrationService['register']>(),
            listInstitutions: vi.fn<RegistrationService['listInstitutions']>().mockResolvedValue([])
        },
        emailVerificationService: {
            verifyEmail: vi.fn<EmailVerificationService['verifyEmail']>()
        },
        emailVerificationResendService: {
            resendVerificationEmail: vi.fn<EmailVerificationResendService['resendVerificationEmail']>()
        },
        loginService: {
            login: vi.fn<LoginService['login']>()
        },
        sessionService: {
            validateSession: vi.fn<SessionService['validateSession']>(),
            revokeSession: vi.fn<SessionService['revokeSession']>()
        },
        sessionCookie: new SessionCookie(applicationUrl),
        teacherRoleRequestService: {
            requestRole: vi.fn<TeacherRoleRequestService['requestRole']>(),
            listOwnRequests: vi.fn<TeacherRoleRequestService['listOwnRequests']>(),
            listPendingRequests: vi.fn<TeacherRoleRequestService['listPendingRequests']>(),
            reviewRequest: vi.fn<TeacherRoleRequestService['reviewRequest']>(),
            cancelRequest: vi.fn<TeacherRoleRequestService['cancelRequest']>()
        }
    };
}