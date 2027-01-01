import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

import {
    requestTeacherRole,
    getOwnTeacherRoleRequests,
    getPendingTeacherRoleRequests,
    reviewTeacherRoleRequest,
    cancelTeacherRoleRequest,
    type TeacherRoleRequest,
    type PendingTeacherRoleRequest
} from '../../../modules/roles/api/teacher-role-request.api';

import {ApiError} from '../../../shared/api/api-client';

const fetchMock = vi.fn<typeof fetch>();

const endpoint = '/api/roles/teacher-requests';

const requestId = '11111111-1111-4111-8111-111111111111';

const pendingRequest: TeacherRoleRequest = {
    id: requestId,
    status: 'PENDING',
    createdAt: '2027-01-01T12:00:00.000Z',
    reviewedAt: null,
    cancelledAt: null
};

const approvedRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'APPROVED',
    reviewedAt: '2027-01-01T13:00:00.000Z'
};

const rejectedRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'REJECTED',
    reviewedAt: '2027-01-01T13:00:00.000Z'
};

const cancelledRequest: TeacherRoleRequest = {
    ...pendingRequest,
    status: 'CANCELLED',
    cancelledAt: '2027-01-01T13:00:00.000Z'
};

const pendingRequestWithRequester: PendingTeacherRoleRequest = {
    ...pendingRequest,
    requester: {
        username: 'wonder_user',
        institution: {
            code: 'EXAMPLE',
            name: 'Example University'
        }
    }
};

beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

// Simulates a JSON response from the teacher role request API
function mockResponse(body: object, status = 200) {

    fetchMock.mockResolvedValueOnce(new Response(
        JSON.stringify(body),
        {status}
    ));
}

// Verifies the teacher role request API contract
function expectRequest(
    route: string,
    method: 'GET' | 'POST' | 'PATCH',
    body?: object
) {

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [path, options] = fetchMock.mock.calls[0] ?? [];

    expect(path).toBe(endpoint + route);
    expect(options?.method).toBe(method);
    expect(options?.credentials).toBe('same-origin');
    expect(options?.body).toBe(
        body === undefined ? undefined : JSON.stringify(body)
    );

    const headers = new Headers(options?.headers);

    expect(headers.get('Accept')).toBe('application/json');

    expect(headers.get('Content-Type')).toBe(
        body === undefined ? null : 'application/json'
    );
}

describe('Teacher role request API', () => {

    describe('Request creation', () => {

        it('should submit a teacher role request', async () => {
            mockResponse({request: pendingRequest}, 201);

            await expect(requestTeacherRole()).resolves.toEqual(pendingRequest);

            expectRequest('', 'POST', {});
        });

        it('should not send user-provided identifiers or roles', async () => {
            mockResponse({request: pendingRequest}, 201);

            await requestTeacherRole();

            expectRequest('', 'POST', {});
        });
    });

    describe('Request history retrieval', () => {

        it.each([
            {
                description: 'pending requests',
                requests: [pendingRequest]
            },
            {
                description: 'previously reviewed requests',
                requests: [approvedRequest, rejectedRequest]
            },
            {
                description: 'previously cancelled requests',
                requests: [cancelledRequest]
            },
            {
                description: 'an empty request history',
                requests: []
            }
        ])('should retrieve $description', async ({requests}) => {

            mockResponse({requests});

            await expect(getOwnTeacherRoleRequests()).resolves.toEqual(requests);

            expectRequest('', 'GET');
        });
    });

    describe('Pending request retrieval', () => {

        it.each([
            {
                description: 'pending requests with requester information',
                requests: [pendingRequestWithRequester]
            },
            {
                description: 'an empty list of pending requests',
                requests: []
            }
        ])('should retrieve $description', async ({requests}) => {

            mockResponse({requests});

            await expect(getPendingTeacherRoleRequests()).resolves.toEqual(requests);

            expectRequest('/pending', 'GET');
        });
    });

    describe('Request review', () => {

        it.each([
            {
                decision: 'APPROVED',
                request: approvedRequest
            },
            {
                decision: 'REJECTED',
                request: rejectedRequest
            }
        ] as const)('should submit the review decision $decision', async ({
            decision, request
        }) => {

            mockResponse({request});

            await expect(reviewTeacherRoleRequest(requestId, decision))
                .resolves.toEqual(request);

            expectRequest(`/${requestId}`, 'PATCH', {decision});
        });

        it('should encode the request identifier as a URL component', async () => {
            mockResponse({
                code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'
            }, 400);

            await expect(reviewTeacherRoleRequest('invalid/id', 'APPROVED'))
                .rejects.toMatchObject({
                    status: 400,
                    code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT'
                });

            expectRequest('/invalid%2Fid', 'PATCH', {decision: 'APPROVED'});
        });
    });

    describe('Request cancellation', () => {

        it('should cancel a pending request without sending user-provided data', async () => {
            mockResponse({request: cancelledRequest});

            await expect(cancelTeacherRoleRequest(requestId)).resolves.toEqual(cancelledRequest);

            expectRequest(`/${requestId}/cancel`, 'PATCH', {});
        });

        it('should encode the request identifier as a URL component', async () => {
            mockResponse({code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT'}, 400);

            await expect(cancelTeacherRoleRequest('invalid/id'))
                .rejects.toMatchObject({
                    status: 400,
                    code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT'
                });

            expectRequest('/invalid%2Fid/cancel', 'PATCH', {});
        });
    });

    describe('API errors', () => {

        it.each([
            {
                description: 'an existing pending request',
                status: 409,
                code: 'TEACHER_ROLE_REQUEST_ALREADY_PENDING',
                execute: () => requestTeacherRole()
            },
            {
                description: 'an already assigned teacher role',
                status: 409,
                code: 'TEACHER_ROLE_ALREADY_ASSIGNED',
                execute: () => requestTeacherRole()
            },
            {
                description: 'an expired session',
                status: 401,
                code: 'AUTHENTICATION_REQUIRED',
                execute: () => getOwnTeacherRoleRequests()
            },
            {
                description: 'insufficient reviewer permissions',
                status: 403,
                code: 'INSUFFICIENT_PERMISSIONS',
                execute: () => getPendingTeacherRoleRequests()
            },
            {
                description: 'a request outside the reviewer scope',
                status: 404,
                code: 'TEACHER_ROLE_REQUEST_NOT_FOUND',
                execute: () => reviewTeacherRoleRequest(requestId, 'APPROVED')
            },
            {
                description: 'an already reviewed request',
                status: 409,
                code: 'TEACHER_ROLE_REQUEST_ALREADY_REVIEWED',
                execute: () => reviewTeacherRoleRequest(requestId, 'APPROVED')
            },
            {
                description: 'an unavailable requester',
                status: 409,
                code: 'TEACHER_ROLE_REQUESTER_UNAVAILABLE',
                execute: () => reviewTeacherRoleRequest(requestId, 'APPROVED')
            },
            {
                description: 'invalid review input',
                status: 400,
                code: 'INVALID_TEACHER_ROLE_REVIEW_INPUT',
                execute: () => reviewTeacherRoleRequest(requestId, 'APPROVED')
            },
            {
                description: 'a cancellation of a request that does not belong to the user',
                status: 404,
                code: 'TEACHER_ROLE_REQUEST_NOT_FOUND',
                execute: () => cancelTeacherRoleRequest(requestId)
            },
            {
                description: 'a request that is no longer pending',
                status: 409,
                code: 'TEACHER_ROLE_REQUEST_NOT_PENDING',
                execute: () => cancelTeacherRoleRequest(requestId)
            },
            {
                description: 'invalid cancellation input',
                status: 400,
                code: 'INVALID_TEACHER_ROLE_CANCELLATION_INPUT',
                execute: () => cancelTeacherRoleRequest(requestId)
            },
            {
                description: 'an unexpected server error',
                status: 500,
                code: 'INTERNAL_SERVER_ERROR',
                execute: () => getOwnTeacherRoleRequests()
            }
        ])('should propagate the API error for $description', async ({
            status, code, execute
        }) => {

            mockResponse({code}, status);

            await expect(execute()).rejects.toMatchObject({
                name: ApiError.name,
                status,
                code
            });

            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it('should propagate network errors', async () => {
            const error = new TypeError('Failed to fetch');

            fetchMock.mockRejectedValueOnce(error);

            await expect(getOwnTeacherRoleRequests()).rejects.toBe(error);

            expectRequest('', 'GET');
        });

        it('should handle unsuccessful responses without a standard error code', async () => {
            mockResponse({}, 500);

            await expect(getOwnTeacherRoleRequests())
                .rejects.toMatchObject({
                    name: ApiError.name,
                    status: 500,
                    code: 'UNEXPECTED_RESPONSE'
                });
        });
    });
});