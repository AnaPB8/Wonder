import {getJson, postJson, patchJson} from '../../../shared/api/api-client';

const TEACHER_ROLE_REQUEST_ENDPOINT = '/api/roles/teacher-requests';

export type TeacherRoleRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type TeacherRoleReviewDecision = 'APPROVED' | 'REJECTED';

export interface TeacherRoleRequest {
    readonly id: string;
    readonly status: TeacherRoleRequestStatus;
    readonly createdAt: string;
    readonly reviewedAt: string | null;
    readonly cancelledAt: string | null;
}

export interface PendingTeacherRoleRequest extends TeacherRoleRequest {
    readonly requester: {
        readonly username: string;
        readonly institution: {
            readonly code: string;
            readonly name: string;
        };
    };
}

interface TeacherRoleRequestResponse {
    readonly request: TeacherRoleRequest;
}

interface TeacherRoleRequestsResponse {
    readonly requests: TeacherRoleRequest[];
}

interface PendingTeacherRoleRequestsResponse {
    readonly requests: PendingTeacherRoleRequest[];
}

// Submits a teacher role request for the authenticated user
export async function requestTeacherRole(): Promise<TeacherRoleRequest> {
    const response = await postJson<TeacherRoleRequestResponse>(
        TEACHER_ROLE_REQUEST_ENDPOINT, {}
    );

    return response.request;
}

// Retrieves the authenticated user's request history
export async function getOwnTeacherRoleRequests(): Promise<TeacherRoleRequest[]> {
    const response = await getJson<TeacherRoleRequestsResponse>(
        TEACHER_ROLE_REQUEST_ENDPOINT
    );

    return response.requests;
}

// Retrieves pending requests within the reviewer's scope
export async function getPendingTeacherRoleRequests(): Promise<PendingTeacherRoleRequest[]> {
    const response = await getJson<PendingTeacherRoleRequestsResponse>(
        `${TEACHER_ROLE_REQUEST_ENDPOINT}/pending`
    );

    return response.requests;
}

// Approves or rejects a pending teacher role request
export async function reviewTeacherRoleRequest(
    requestId: string,
    decision: TeacherRoleReviewDecision
): Promise<TeacherRoleRequest> {

    const response = await patchJson<TeacherRoleRequestResponse>(
        `${TEACHER_ROLE_REQUEST_ENDPOINT}/${encodeURIComponent(requestId)}`,
        {decision}
    );

    return response.request;
}

// Cancels a pending teacher role request owned by the authenticated user
export async function cancelTeacherRoleRequest(requestId: string): Promise<TeacherRoleRequest> {

    const response = await patchJson<TeacherRoleRequestResponse>(
        `${TEACHER_ROLE_REQUEST_ENDPOINT}/${encodeURIComponent(requestId)}/cancel`,
        {}
    );

    return response.request;
}