import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {type Express} from 'express';
import request from 'supertest';

import {createApp} from '../../app.js';
import {type SessionPrincipal} from '../../modules/auth/services/session.service.js';
import {TeacherRoleRequestError} from '../../modules/roles/services/teacher-role-request.service.js';
import {applicationUrl, createMockAuthDependencies} from './helpers/auth-app.js';

// Integration tests for teacher role requests using mocked services
describe('Teacher role request API', () => {

    const endpoint = '/api/roles/teacher-requests';
    const pendingEndpoint = `${endpoint}/pending`;

    const requestId = '11111111-1111-4111-8111-111111111111';
    const userId = '22222222-2222-4222-8222-222222222222';
    const reviewerId = '33333333-3333-4333-8333-333333333333';
    const institutionId = '44444444-4444-4444-8444-444444444444';

    const reviewEndpoint = `${endpoint}/${requestId}`;
    const cancelEndpoint = `${reviewEndpoint}/cancel`;

    // Example session token used only for testing
    const token = Buffer.alloc(32, 1).toString('base64url');
    const cookie = `__Host-wonder_session=${token}`;

    const applicant: SessionPrincipal = {
        userId,
        username: 'wonder_user',
        institutionId,
        locale: 'es',
        roles: []
    };

    const student: SessionPrincipal = {
        ...applicant,
        roles: ['STUDENT']
    };

    const teacher: SessionPrincipal = {
        ...applicant,
        userId: reviewerId,
        username: 'wonder_teacher',
        roles: ['TEACHER']
    };

    const administrator: SessionPrincipal = {
        ...teacher,
        username: 'wonder_admin',
        roles: ['ADMIN']
    };

    const pendingRequest = {
        id: requestId,
        status: 'PENDING' as const,
        createdAt: new Date('2027-01-01T12:00:00.000Z'),
        reviewedAt: null,
        cancelledAt: null
    };

    const approvedRequest = {
        ...pendingRequest,
        status: 'APPROVED' as const,
        reviewedAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const rejectedRequest = {
        ...pendingRequest,
        status: 'REJECTED' as const,
        reviewedAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const cancelledRequest = {
        ...pendingRequest,
        status: 'CANCELLED' as const,
        cancelledAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const pendingRequestWithRequester = {
        ...pendingRequest,
        requester: {
            username: applicant.username,
            institution: {
                code: 'EXAMPLE',
                name: 'Example University'
            }
        }
    };

    const pendingResponse = {
        ...pendingRequest,
        createdAt: pendingRequest.createdAt.toISOString()
    };

    const approvedResponse = {
        ...approvedRequest,
        createdAt: approvedRequest.createdAt.toISOString(),
        reviewedAt: approvedRequest.reviewedAt.toISOString()
    };

    const rejectedResponse = {
        ...rejectedRequest,
        createdAt: rejectedRequest.createdAt.toISOString(),
        reviewedAt: rejectedRequest.reviewedAt.toISOString()
    };

    const cancelledResponse = {
        ...cancelledRequest,
        createdAt: cancelledRequest.createdAt.toISOString(),
        cancelledAt: cancelledRequest.cancelledAt.toISOString()
    };

    const pendingResponseWithRequester = {
        ...pendingResponse,
        requester: pendingRequestWithRequester.requester
    };

    const operations = [
        {
            description: 'request creation',
            method: 'post',
            path: endpoint,
            serviceMethod: 'requestRole'
        },
        {
            description: 'request history retrieval',
            method: 'get',
            path: endpoint,
            serviceMethod: 'listOwnRequests'
        },
        {
            description: 'pending request retrieval',
            method: 'get',
            path: pendingEndpoint,
            serviceMethod: 'listPendingRequests'
        },
        {
            description: 'request review',
            method: 'patch',
            path: reviewEndpoint,
            serviceMethod: 'reviewRequest'
        },
        {
            description: 'request cancellation',
            method: 'patch',
            path: cancelEndpoint,
            serviceMethod: 'cancelRequest'
        }
    ] as const;

    let dependencies: ReturnType<typeof createMockAuthDependencies>;
    let app: Express;

    beforeEach(() => {
        dependencies = createMockAuthDependencies();

        dependencies.sessionService.validateSession.mockResolvedValue(applicant);

        dependencies.teacherRoleRequestService.requestRole.mockResolvedValue(pendingRequest);
        dependencies.teacherRoleRequestService.listOwnRequests.mockResolvedValue([pendingRequest]);
        dependencies.teacherRoleRequestService.listPendingRequests.mockResolvedValue([
            pendingRequestWithRequester
        ]);
        dependencies.teacherRoleRequestService.reviewRequest.mockResolvedValue(approvedRequest);
        dependencies.teacherRoleRequestService.cancelRequest.mockResolvedValue(cancelledRequest);

        app = createApp(dependencies, applicationUrl);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Creates authenticated requests from the trusted application origin
    function post(path: string) {
        return request(app)
            .post(path)
            .set('Origin', applicationUrl)
            .set('Cookie', cookie);
    }

    function get(path: string) {
        return request(app)
            .get(path)
            .set('Cookie', cookie);
    }

    function patch(path: string) {
        return request(app)
            .patch(path)
            .set('Origin', applicationUrl)
            .set('Cookie', cookie);
    }

    // Checks that no teacher role request operations have been performed
    function expectNoServiceCalls(): void {
        expect(dependencies.teacherRoleRequestService.requestRole).not.toHaveBeenCalled();
        expect(dependencies.teacherRoleRequestService.listOwnRequests).not.toHaveBeenCalled();
        expect(dependencies.teacherRoleRequestService.listPendingRequests).not.toHaveBeenCalled();
        expect(dependencies.teacherRoleRequestService.reviewRequest).not.toHaveBeenCalled();
        expect(dependencies.teacherRoleRequestService.cancelRequest).not.toHaveBeenCalled();
    }

    describe('Authentication', () => {

        it.each(operations)('should require authentication for $description', async ({method, path}) => {
            const response = await request(app)[method](path)
                .set('Origin', applicationUrl);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});

            expect(dependencies.sessionService.validateSession).not.toHaveBeenCalled();
            expectNoServiceCalls();
        });

        it.each(operations)('should reject invalid sessions for $description', async ({method, path}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(null);

            const response = await request(app)[method](path)
                .set('Origin', applicationUrl)
                .set('Cookie', cookie);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});

            expect(dependencies.sessionService.validateSession)
                .toHaveBeenCalledWith(token);

            expectNoServiceCalls();
        });
    });

    describe('Request creation', () => {

        const eligibleAccounts = [
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student},
            {description: 'an administrator', account: administrator}
        ];

        it.each(eligibleAccounts)('should allow request creation by $description', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await post(endpoint);

            expect(response.status).toBe(201);
            expect(response.body).toEqual({request: pendingResponse});
            expect(response.headers['cache-control']).toBe('no-store');

            expect(dependencies.teacherRoleRequestService.requestRole)
                .toHaveBeenCalledTimes(1);

            expect(dependencies.teacherRoleRequestService.requestRole)
                .toHaveBeenCalledWith(account.userId);
        });

        it('should accept an empty request body', async () => {
            const response = await post(endpoint).send({});

            expect(response.status).toBe(201);
            expect(response.body).toEqual({request: pendingResponse});

            expect(dependencies.teacherRoleRequestService.requestRole)
                .toHaveBeenCalledWith(userId);
        });

        it.each([
            {description: 'a requester identifier', body: {requesterUserId: reviewerId}},
            {description: 'a user identifier', body: {userId: reviewerId}},
            {description: 'a role', body: {role: 'TEACHER'}},
            {description: 'a request status', body: {status: 'APPROVED'}},
            {description: 'a reviewer identifier', body: {reviewerUserId: reviewerId}},
            {description: 'an institution identifier', body: {institutionId}}
        ])('should reject request creation containing $description', async ({body}) => {
            const response = await post(endpoint).send(body);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                code: 'INVALID_TEACHER_ROLE_REQUEST_INPUT'
            });

            expectNoServiceCalls();
        });

        it('should return a conflict when the user already has the teacher role', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);

            dependencies.teacherRoleRequestService.requestRole.mockRejectedValueOnce(
                new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED')
            );

            const response = await post(endpoint);

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                code: 'TEACHER_ROLE_ALREADY_ASSIGNED'
            });
        });

        it('should return a conflict when another request is pending', async () => {
            dependencies.teacherRoleRequestService.requestRole.mockRejectedValueOnce(
                new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_PENDING')
            );

            const response = await post(endpoint);

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                code: 'TEACHER_ROLE_REQUEST_ALREADY_PENDING'
            });
        });
    });

    describe('Request history retrieval', () => {

        it.each([
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student},
            {description: 'a teacher', account: teacher},
            {description: 'an administrator', account: administrator}
        ])('should allow $description to retrieve their own request history', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await get(endpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                requests: [pendingResponse]
            });
            expect(response.headers['cache-control']).toBe('no-store');

            expect(dependencies.teacherRoleRequestService.listOwnRequests)
                .toHaveBeenCalledTimes(1);

            expect(dependencies.teacherRoleRequestService.listOwnRequests)
                .toHaveBeenCalledWith(account.userId);
        });

        it('should return an empty history when no requests exist', async () => {
            dependencies.teacherRoleRequestService.listOwnRequests.mockResolvedValueOnce([]);

            const response = await get(endpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({requests: []});
        });

        it('should return previously approved requests', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);
            dependencies.teacherRoleRequestService.listOwnRequests.mockResolvedValueOnce([
                approvedRequest
            ]);

            const response = await get(endpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                requests: [approvedResponse]
            });
        });

        it('should return previously cancelled requests', async () => {
            dependencies.teacherRoleRequestService.listOwnRequests.mockResolvedValueOnce([
                cancelledRequest
            ]);
            const response = await get(endpoint);
            expect(response.status).toBe(200);
            expect(response.body).toEqual({requests: [cancelledResponse]});
        });

        it('should derive the requester identifier exclusively from the session', async () => {
            const response = await get(endpoint).query({userId: reviewerId});

            expect(response.status).toBe(200);

            expect(dependencies.teacherRoleRequestService.listOwnRequests)
                .toHaveBeenCalledWith(userId);
        });
    });

    describe('Reviewer permissions', () => {

        const unauthorizedAccounts = [
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student}
        ];

        it.each(unauthorizedAccounts)('should prevent $description from retrieving pending requests', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await get(pendingEndpoint);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});

            expectNoServiceCalls();
        });

        it.each(unauthorizedAccounts)('should prevent $description from reviewing requests', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await patch(reviewEndpoint).send({
                decision: 'APPROVED'
            });

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});

            expectNoServiceCalls();
        });
    });

    describe('Pending request retrieval', () => {

        const authorizedReviewers = [
            {description: 'a teacher', account: teacher},
            {description: 'an administrator', account: administrator},
            {
                description: 'a user with both reviewer roles',
                account: {
                    ...teacher,
                    roles: ['TEACHER', 'ADMIN'] as const
                }
            }
        ];

        it.each(authorizedReviewers)('should allow $description to retrieve pending requests', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await get(pendingEndpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                requests: [pendingResponseWithRequester]
            });
            expect(response.headers['cache-control']).toBe('no-store');

            expect(dependencies.teacherRoleRequestService.listPendingRequests)
                .toHaveBeenCalledTimes(1);

            expect(dependencies.teacherRoleRequestService.listPendingRequests)
                .toHaveBeenCalledWith(account.userId);
        });

        it('should return an empty list when no pending requests exist', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);
            dependencies.teacherRoleRequestService.listPendingRequests.mockResolvedValueOnce([]);

            const response = await get(pendingEndpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({requests: []});
        });

        it('should derive the reviewer identity exclusively from the session', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);

            const response = await get(pendingEndpoint).query({
                reviewerUserId: userId,
                institutionId: '55555555-5555-4555-8555-555555555555'
            });

            expect(response.status).toBe(200);

            expect(dependencies.teacherRoleRequestService.listPendingRequests)
                .toHaveBeenCalledWith(reviewerId);
        });
    });

    describe('Request review', () => {

        beforeEach(() => {
            dependencies.sessionService.validateSession.mockResolvedValue(teacher);
        });

        it.each([
            {description: 'a teacher', account: teacher},
            {description: 'an administrator', account: administrator}
        ])('should allow request approval by $description', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await patch(reviewEndpoint).send({
                decision: 'APPROVED'
            });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                request: approvedResponse
            });
            expect(response.headers['cache-control']).toBe('no-store');

            expect(dependencies.teacherRoleRequestService.reviewRequest)
                .toHaveBeenCalledTimes(1);

            expect(dependencies.teacherRoleRequestService.reviewRequest)
                .toHaveBeenCalledWith(account.userId, requestId, 'APPROVED');
        });

        it('should allow request rejection', async () => {
            dependencies.teacherRoleRequestService.reviewRequest.mockResolvedValueOnce(
                rejectedRequest
            );

            const response = await patch(reviewEndpoint).send({
                decision: 'REJECTED'
            });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                request: rejectedResponse
            });

            expect(dependencies.teacherRoleRequestService.reviewRequest)
                .toHaveBeenCalledWith(reviewerId, requestId, 'REJECTED');
        });

        it('should reject an invalid request identifier', async () => {
            const response = await patch(`${endpoint}/invalid-id`).send({
                decision: 'APPROVED'
            });

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'
            });

            expectNoServiceCalls();
        });

        it('should reject a review without a request body', async () => {
            const response = await patch(reviewEndpoint);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'
            });

            expectNoServiceCalls();
        });

        it.each([
            {description: 'an empty object', body: {}},
            {description: 'a pending decision', body: {decision: 'PENDING'}},
            {description: 'a cancelled decision', body: {decision: 'CANCELLED'}},
            {description: 'an unknown decision', body: {decision: 'INVALID'}},
            {description: 'a lowercase decision', body: {decision: 'approved'}},
            {description: 'a numerical decision', body: {decision: 1}},
            {description: 'a null decision', body: {decision: null}},
            {description: 'a role instead of a decision', body: {role: 'TEACHER'}},
            {
                description: 'a supplied reviewer identifier',
                body: {decision: 'APPROVED', reviewerUserId: userId}
            },
            {
                description: 'a supplied requester identifier',
                body: {decision: 'APPROVED', requesterUserId: userId}
            },
            {
                description: 'a supplied institution identifier',
                body: {decision: 'APPROVED', institutionId}
            },
            {
                description: 'a supplied review date',
                body: {decision: 'APPROVED', reviewedAt: '2027-01-01T12:00:00.000Z'}
            }
        ])('should reject review input containing $description', async ({body}) => {
            const response = await patch(reviewEndpoint).send(body);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'
            });

            expectNoServiceCalls();
        });

        it.each([
            {
                description: 'the reviewer is not authorized',
                code: 'INSUFFICIENT_PERMISSIONS',
                status: 403
            },
            {
                description: 'the request does not exist or is outside the reviewer scope',
                code: 'TEACHER_ROLE_REQUEST_NOT_FOUND',
                status: 404
            },
            {
                description: 'the request has already been reviewed',
                code: 'TEACHER_ROLE_REQUEST_ALREADY_REVIEWED',
                status: 409
            },
            {
                description: 'the request is no longer pending',
                code: 'TEACHER_ROLE_REQUEST_NOT_PENDING',
                status: 409
            },
            {
                description: 'the requester is unavailable',
                code: 'TEACHER_ROLE_REQUESTER_UNAVAILABLE',
                status: 409
            },
            {
                description: 'the requester already has the teacher role',
                code: 'TEACHER_ROLE_ALREADY_ASSIGNED',
                status: 409
            }
        ] as const)('should return the corresponding error when $description', async ({code, status}) => {
            dependencies.teacherRoleRequestService.reviewRequest.mockRejectedValueOnce(
                new TeacherRoleRequestError(code)
            );

            const response = await patch(reviewEndpoint).send({
                decision: 'APPROVED'
            });

            expect(response.status).toBe(status);
            expect(response.body).toEqual({code});
        });
    });

    describe('Request cancellation', () => {

        it.each([
            {description: 'a user without roles', account: applicant},
            {description: 'a student', account: student},
            {description: 'a teacher', account: teacher},
            {description: 'an administrator', account: administrator}
        ])('should allow cancellation by $description', async ({account}) => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(account);

            const response = await patch(cancelEndpoint);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({request: cancelledResponse});
            expect(response.headers['cache-control']).toBe('no-store');
            expect(dependencies.teacherRoleRequestService.cancelRequest)
                .toHaveBeenCalledTimes(1);
            expect(dependencies.teacherRoleRequestService.cancelRequest)
                .toHaveBeenCalledWith(account.userId, requestId);
            expect(dependencies.teacherRoleRequestService.reviewRequest).not.toHaveBeenCalled();
        });

        it('should accept an empty request body', async () => {
            const response = await patch(cancelEndpoint).send({});

            expect(response.status).toBe(200);
            expect(response.body).toEqual({request: cancelledResponse});
            expect(dependencies.teacherRoleRequestService.cancelRequest)
                .toHaveBeenCalledWith(userId, requestId);
        });

        it('should reject an invalid request identifier', async () => {
            const response = await patch(`${endpoint}/invalid-id/cancel`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT'});
            expectNoServiceCalls();
        });

        it.each([
            {description: 'a requester identifier', body: {requesterUserId: reviewerId}},
            {description: 'a user identifier', body: {userId: reviewerId}},
            {description: 'a decision', body: {decision: 'CANCELLED'}},
            {description: 'a cancellation date', body: {cancelledAt: '2027-01-01T13:00:00.000Z'}},
            {description: 'a role', body: {role: 'TEACHER'}}
        ])('should reject cancellation input containing $description', async ({body}) => {
            const response = await patch(cancelEndpoint).send(body);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT'});
            expectNoServiceCalls();
        });

        it.each([
            {code: 'TEACHER_ROLE_REQUEST_NOT_FOUND', status: 404},
            {code: 'TEACHER_ROLE_REQUEST_NOT_PENDING', status: 409}
        ] as const)('should return the corresponding error for $code', async ({code, status}) => {
            dependencies.teacherRoleRequestService.cancelRequest.mockRejectedValueOnce(
                new TeacherRoleRequestError(code)
            );

            const response = await patch(cancelEndpoint);

            expect(response.status).toBe(status);
            expect(response.body).toEqual({code});
        });
    });

    describe('Account and permission changes', () => {

        it.each(operations)('should reject $description when the account is no longer available', async ({
            method, path, serviceMethod
        }) => {

            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);

            dependencies.teacherRoleRequestService[serviceMethod].mockRejectedValueOnce(
                new TeacherRoleRequestError('AUTHENTICATION_REQUIRED')
            );

            const operation = request(app)[method](path)
                .set('Origin', applicationUrl)
                .set('Cookie', cookie);

            if (path === reviewEndpoint) {
                operation.send({decision: 'APPROVED'});
            }

            const response = await operation;

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });

        it('should reject pending request retrieval if reviewer permissions have changed', async () => {
            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);

            dependencies.teacherRoleRequestService.listPendingRequests.mockRejectedValueOnce(
                new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS')
            );

            const response = await get(pendingEndpoint);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});
        });
    });

    describe('Origin protection', () => {

        const modifyingOperations = [
            {description: 'request creation', method: 'post', path: endpoint},
            {description: 'request review', method: 'patch', path: reviewEndpoint},
            {description: 'request cancellation', method: 'patch', path: cancelEndpoint}
        ] as const;

        it.each(modifyingOperations)('should reject $description from an untrusted origin', async ({method, path}) => {
            const response = await request(app)[method](path)
                .set('Origin', 'https://untrusted.example')
                .set('Cookie', cookie);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INVALID_ORIGIN'});

            expect(dependencies.sessionService.validateSession).not.toHaveBeenCalled();
            expectNoServiceCalls();
        });

        it.each(modifyingOperations)('should reject $description without an origin', async ({method, path}) => {
            const response = await request(app)[method](path)
                .set('Cookie', cookie);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INVALID_ORIGIN'});

            expect(dependencies.sessionService.validateSession).not.toHaveBeenCalled();
            expectNoServiceCalls();
        });
    });

    describe('Unexpected errors', () => {

        it.each(operations)('should handle unexpected errors during $description without exposing internal information', async ({
            method, path, serviceMethod
        }) => {

            const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
            const internalError = 'example-sensitive-error-details';

            dependencies.sessionService.validateSession.mockResolvedValueOnce(teacher);

            dependencies.teacherRoleRequestService[serviceMethod].mockRejectedValueOnce(
                new Error(internalError)
            );

            const operation = request(app)[method](path)
                .set('Origin', applicationUrl)
                .set('Cookie', cookie);

            if (path === reviewEndpoint) {
                operation.send({decision: 'APPROVED'});
            }

            const response = await operation;

            expect(response.status).toBe(500);
            expect(response.body).toEqual({code: 'INTERNAL_SERVER_ERROR'});
            expect(response.text).not.toContain(internalError);
            expect(response.text).not.toContain(token);

            expect(errorLog).toHaveBeenCalledTimes(1);
            expect(errorLog).toHaveBeenCalledWith(
                'Unexpected error while processing a request.'
            );
        });
    });
});