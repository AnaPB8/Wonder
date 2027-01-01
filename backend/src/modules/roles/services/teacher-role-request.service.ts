import {Prisma, type PrismaClient} from '../../../generated/prisma/client.js';

const MAX_TRANSACTION_ATTEMPTS = 3;

const ACCOUNT_SELECT = {
    status: true,
    emailVerifiedAt: true,
    institutionId: true,
    roles: {
        select: {role: true}
    }
} satisfies Prisma.UserSelect;

const REQUEST_SELECT = {
    id: true,
    status: true,
    createdAt: true,
    reviewedAt: true,
    cancelledAt: true
} satisfies Prisma.TeacherRoleRequestSelect;

const PENDING_REQUEST_SELECT = {
    ...REQUEST_SELECT,
    requester: {
        select: {
            username: true,
            institution: {
                select: {
                    code: true,
                    name: true
                }
            }
        }
    }
} satisfies Prisma.TeacherRoleRequestSelect;

type TeacherRoleRequestSummary = Prisma.TeacherRoleRequestGetPayload<{
    select: typeof REQUEST_SELECT
}>;

type PendingTeacherRoleRequestSummary = Prisma.TeacherRoleRequestGetPayload<{
    select: typeof PENDING_REQUEST_SELECT
}>;

export type TeacherRoleReviewDecision = 'APPROVED' | 'REJECTED';

// Expected teacher role request errors
export class TeacherRoleRequestError extends Error {

    constructor(
        readonly code: 'AUTHENTICATION_REQUIRED'
            | 'INSUFFICIENT_PERMISSIONS'
            | 'TEACHER_ROLE_ALREADY_ASSIGNED'
            | 'TEACHER_ROLE_REQUEST_ALREADY_PENDING'
            | 'TEACHER_ROLE_REQUEST_NOT_FOUND'
            | 'TEACHER_ROLE_REQUEST_ALREADY_REVIEWED'
            | 'TEACHER_ROLE_REQUEST_NOT_PENDING'
            | 'TEACHER_ROLE_REQUESTER_UNAVAILABLE'
    ) {
        super(code);
        this.name = 'TeacherRoleRequestError';
    }
}

// Manages requests for the teacher role
export class TeacherRoleRequestService {

    constructor(private readonly prisma: PrismaClient) {}

    // Creates a teacher role request for an eligible account
    async requestRole(userId: string): Promise<TeacherRoleRequestSummary> {

        return this.runTransaction(async tx => {

            const user = await this.getActiveAccount(tx, userId);

            if (user.roles.some(({role}) => role === 'TEACHER')) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED');
            }

            const pendingRequest = await tx.teacherRoleRequest.findFirst({
                where: {
                    requesterUserId: userId,
                    status: 'PENDING'
                },
                select: {id: true}
            });

            if (pendingRequest) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_PENDING');
            }

            return tx.teacherRoleRequest.create({
                data: {
                    requesterUserId: userId
                },
                select: REQUEST_SELECT
            });
        });
    }

    // Retrieves the request history of the authenticated user
    async listOwnRequests(userId: string): Promise<TeacherRoleRequestSummary[]> {

        return this.runTransaction(async tx => {

            await this.getActiveAccount(tx, userId);

            return tx.teacherRoleRequest.findMany({
                where: {requesterUserId: userId},
                orderBy: [
                    {createdAt: 'desc'}, {id: 'desc'}
                ],
                select: REQUEST_SELECT
            });
        });
    }

    // Retrieves pending requests within the reviewer's scope
    async listPendingRequests(
        reviewerUserId: string
    ): Promise<PendingTeacherRoleRequestSummary[]> {

        return this.runTransaction(async tx => {

            const reviewer = await this.getReviewerAccount(tx, reviewerUserId);

            return tx.teacherRoleRequest.findMany({
                where: {
                    status: 'PENDING',
                    requesterUserId: {not: reviewerUserId},
                    ...(!reviewer.isAdministrator ? {
                        requester: {
                            institutionId: reviewer.institutionId
                        }
                    } : {})
                },
                orderBy: [
                    {createdAt: 'asc'}, {id: 'asc'}
                ],
                select: PENDING_REQUEST_SELECT
            });
        });
    }

    // Reviews a pending request and grants the teacher role on approval
    async reviewRequest(
        reviewerUserId: string,
        requestId: string,
        decision: TeacherRoleReviewDecision
    ): Promise<TeacherRoleRequestSummary> {

        return this.runTransaction(async tx => {

            const reviewer = await this.getReviewerAccount(tx, reviewerUserId);

            const request = await tx.teacherRoleRequest.findUnique({
                where: {id: requestId},
                select: {
                    id: true,
                    requesterUserId: true,
                    status: true,
                    requester: {
                        select: ACCOUNT_SELECT
                    }
                }
            });

            if (!request || (!reviewer.isAdministrator
                && request.requester.institutionId !== reviewer.institutionId)) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_FOUND');
            }

            if (request.requesterUserId === reviewerUserId) {
                throw new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS');
            }

            if (request.status === 'CANCELLED') {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING');
            }

            if (request.status !== 'PENDING') {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_REVIEWED');
            }

            if (decision === 'APPROVED') {

                if (request.requester.status !== 'ACTIVE'
                    || request.requester.emailVerifiedAt === null) {
                    throw new TeacherRoleRequestError('TEACHER_ROLE_REQUESTER_UNAVAILABLE');
                }

                if (request.requester.roles.some(({role}) => role === 'TEACHER')) {
                    throw new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED');
                }
            }

            const updated = await tx.teacherRoleRequest.updateMany({
                where: {
                    id: request.id,
                    status: 'PENDING'
                },
                data: {
                    status: decision,
                    reviewerUserId,
                    reviewedAt: new Date()
                }
            });

            if (updated.count !== 1) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING');
            }

            if (decision === 'APPROVED') {
                await tx.userRole.create({
                    data: {
                        userId: request.requesterUserId,
                        role: 'TEACHER'
                    },
                    select: {userId: true}
                });
            }

            await tx.auditLog.create({
                data: {
                    actorUserId: reviewerUserId,
                    action: decision === 'APPROVED'
                        ? 'TEACHER_ROLE_REQUEST_APPROVED'
                        : 'TEACHER_ROLE_REQUEST_REJECTED',
                    targetType: 'TeacherRoleRequest',
                    targetId: request.id,
                    outcome: 'SUCCESS'
                },
                select: {id: true}
            });

            return tx.teacherRoleRequest.findUniqueOrThrow({
                where: {id: request.id},
                select: REQUEST_SELECT
            });
        });
    }

    // Cancels a pending request owned by the authenticated user
    async cancelRequest(
        userId: string,
        requestId: string
    ): Promise<TeacherRoleRequestSummary> {

        return this.runTransaction(async tx => {

            await this.getActiveAccount(tx, userId);

            const request = await tx.teacherRoleRequest.findFirst({
                where: {
                    id: requestId,
                    requesterUserId: userId
                },
                select: {
                    id: true,
                    status: true
                }
            });

            if (!request) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_FOUND');
            }

            if (request.status !== 'PENDING') {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING');
            }

            const updated = await tx.teacherRoleRequest.updateMany({
                where: {
                    id: request.id,
                    requesterUserId: userId,
                    status: 'PENDING'
                },
                data: {
                    status: 'CANCELLED',
                    cancelledAt: new Date()
                }
            });

            if (updated.count !== 1) {
                throw new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING');
            }

            await tx.auditLog.create({
                data: {
                    actorUserId: userId,
                    action: 'TEACHER_ROLE_REQUEST_CANCELLED',
                    targetType: 'TeacherRoleRequest',
                    targetId: request.id,
                    outcome: 'SUCCESS'
                },
                select: {id: true}
            });

            return tx.teacherRoleRequest.findUniqueOrThrow({
                where: {id: request.id},
                select: REQUEST_SELECT
            });
        });
    }

    // Rechecks the current account state
    private async getActiveAccount(
        tx: Prisma.TransactionClient,
        userId: string
    ) {

        const user = await tx.user.findUnique({
            where: {id: userId},
            select: ACCOUNT_SELECT
        });

        if (!user || user.status !== 'ACTIVE' || user.emailVerifiedAt === null) {
            throw new TeacherRoleRequestError('AUTHENTICATION_REQUIRED');
        }

        return user;
    }

    // Rechecks the reviewer's permissions and institutional scope
    private async getReviewerAccount(
        tx: Prisma.TransactionClient,
        userId: string
    ) {

        const user = await this.getActiveAccount(tx, userId);

        const isAdministrator = user.roles.some(({role}) => role === 'ADMIN');
        const isTeacher = user.roles.some(({role}) => role === 'TEACHER');

        if (!isAdministrator && !isTeacher) {
            throw new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS');
        }

        return {
            institutionId: user.institutionId,
            isAdministrator
        };
    }

    // Retries transactions affected by concurrent requests
    private async runTransaction<T>(
        operation: (tx: Prisma.TransactionClient) => Promise<T>,
        attempt = 1
    ): Promise<T> {

        try {
            return await this.prisma.$transaction(operation, {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable
            });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError
                && (error.code === 'P2034' || error.code === 'P2002')
                && attempt < MAX_TRANSACTION_ATTEMPTS) {
                return this.runTransaction(operation, attempt + 1);
            }

            throw error;
        }
    }
}