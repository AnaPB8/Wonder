import {Router, type Response} from 'express';

import {
    createTeacherRoleRequestSchema,
    teacherRoleRequestParamsSchema,
    reviewTeacherRoleRequestSchema,
    cancelTeacherRoleRequestSchema
} from '../schemas/teacher-role-request.schema.js';
import {
    TeacherRoleRequestError,
    type TeacherRoleRequestService
} from '../services/teacher-role-request.service.js';
import {type SessionService} from '../../auth/services/session.service.js';
import {type SessionCookie} from '../../auth/http/session-cookie.js';
import {createRequireSession} from '../../auth/middleware/auth-session.middleware.js';
import {createRequireAnyRole} from '../../auth/middleware/auth-role.middleware.js';

export interface TeacherRoleRequestRouterDependencies {
    readonly teacherRoleRequestService: Pick<TeacherRoleRequestService,
        'requestRole' | 'listOwnRequests' | 'listPendingRequests' | 'reviewRequest' | 'cancelRequest'>;
    readonly sessionService: Pick<SessionService, 'validateSession'>;
    readonly sessionCookie: SessionCookie;
}

const ERROR_STATUS: Record<TeacherRoleRequestError['code'], number> = {
    AUTHENTICATION_REQUIRED: 401,
    INSUFFICIENT_PERMISSIONS: 403,
    TEACHER_ROLE_ALREADY_ASSIGNED: 409,
    TEACHER_ROLE_REQUEST_ALREADY_PENDING: 409,
    TEACHER_ROLE_REQUEST_NOT_FOUND: 404,
    TEACHER_ROLE_REQUEST_ALREADY_REVIEWED: 409,
    TEACHER_ROLE_REQUEST_NOT_PENDING: 409,
    TEACHER_ROLE_REQUESTER_UNAVAILABLE: 409
};

// Creates the teacher role request routes with their required dependencies
export function createTeacherRoleRequestRouter(
    dependencies: TeacherRoleRequestRouterDependencies
): Router {

    const {
        teacherRoleRequestService,
        sessionService,
        sessionCookie
    } = dependencies;

    const router = Router();
    const requireSession = createRequireSession(sessionService, sessionCookie);
    const requireReviewer = createRequireAnyRole('ADMIN', 'TEACHER');

    // All teacher role request routes require authentication
    router.use(requireSession);

    // Creates a teacher role request for the authenticated user
    router.post('/', async (req, res) => {

        const result = createTeacherRoleRequestSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_TEACHER_ROLE_REQUEST_INPUT'});
            return;
        }

        try {
            const request = await teacherRoleRequestService.requestRole(
                getAuthenticatedUserId(res)
            );

            res.status(201).json({request});
        } catch (error) {
            handleTeacherRoleRequestError(error, res);
        }
    });

    // Returns the authenticated user's request history
    router.get('/', async (_req, res) => {

        try {
            const requests = await teacherRoleRequestService.listOwnRequests(
                getAuthenticatedUserId(res)
            );

            res.status(200).json({requests});
        } catch (error) {
            handleTeacherRoleRequestError(error, res);
        }
    });

    // Returns pending requests within the reviewer's scope
    router.get('/pending', requireReviewer, async (_req, res) => {

        try {
            const requests = await teacherRoleRequestService.listPendingRequests(
                getAuthenticatedUserId(res)
            );

            res.status(200).json({requests});
        } catch (error) {
            handleTeacherRoleRequestError(error, res);
        }
    });

    // Approves or rejects a pending teacher role request
    router.patch('/:requestId', requireReviewer, async (req, res) => {

        const params = teacherRoleRequestParamsSchema.safeParse(req.params);
        const result = reviewTeacherRoleRequestSchema.safeParse(req.body);

        if (!params.success || !result.success) {
            res.status(400).json({code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'});
            return;
        }

        try {
            const request = await teacherRoleRequestService.reviewRequest(
                getAuthenticatedUserId(res),
                params.data.requestId,
                result.data.decision
            );

            res.status(200).json({request});
        } catch (error) {
            handleTeacherRoleRequestError(error, res);
        }
    });

    // Cancels a pending teacher role request owned by the authenticated user
    router.patch('/:requestId/cancel', async (req, res) => {
        const params = teacherRoleRequestParamsSchema.safeParse(req.params);
        const result = cancelTeacherRoleRequestSchema.safeParse(req.body);

        if (!params.success || !result.success) {
            res.status(400).json({code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT'});
            return;
        }

        try {
            const request = await teacherRoleRequestService.cancelRequest(
                getAuthenticatedUserId(res),
                params.data.requestId
            );
            res.status(200).json({request});
        } catch (error) {
            handleTeacherRoleRequestError(error, res);
        }
    });

    return router;
}

// Retrieves the user identifier from the authenticated session
function getAuthenticatedUserId(res: Response): string {

    const principal = res.locals.sessionPrincipal;

    if (!principal) {
        throw new TeacherRoleRequestError('AUTHENTICATION_REQUIRED');
    }

    return principal.userId;
}

// Maps expected service errors to HTTP responses
function handleTeacherRoleRequestError(error: unknown, res: Response): void {

    if (!(error instanceof TeacherRoleRequestError)) {
        throw error;
    }

    res.status(ERROR_STATUS[error.code]).json({code: error.code});
}