import {describe, it, expect, vi, beforeEach} from 'vitest';

import {Prisma, type PrismaClient} from '../../../../../generated/prisma/client.js';
import {
    TeacherRoleRequestService,
    TeacherRoleRequestError
} from '../../../../../modules/roles/services/teacher-role-request.service.js';

// Unit tests for teacher role requests
describe('TeacherRoleRequestService', () => {

    const userId = '11111111-1111-4111-8111-111111111111';
    const requestId = '22222222-2222-4222-8222-222222222222';
    const reviewerId = '44444444-4444-4444-8444-444444444444';
    const institutionId = '550e8400-e29b-41d4-a716-446655440000';
    const otherInstitutionId = '550e8400-e29b-41d4-a716-446655440001';

    const activeAccount = {
        status: 'ACTIVE',
        emailVerifiedAt: new Date('2026-12-30T12:00:00.000Z'),
        institutionId,
        roles: []
    };

    const teacherAccount = {
        ...activeAccount,
        roles: [{role: 'TEACHER'}]
    };

    const administratorAccount = {
        ...activeAccount,
        roles: [{role: 'ADMIN'}]
    };

    const pendingRequest = {
        id: requestId,
        status: 'PENDING',
        createdAt: new Date('2027-01-01T12:00:00.000Z'),
        reviewedAt: null,
        cancelledAt: null
    };

    const rejectedRequest = {
        id: '33333333-3333-4333-8333-333333333333',
        status: 'REJECTED',
        createdAt: new Date('2026-12-30T12:00:00.000Z'),
        reviewedAt: new Date('2026-12-31T12:00:00.000Z'),
        cancelledAt: null
    };

    const approvedRequest = {
        ...pendingRequest,
        status: 'APPROVED',
        reviewedAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const reviewedRejection = {
        ...pendingRequest,
        status: 'REJECTED',
        reviewedAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const cancelledRequest = {
        ...pendingRequest,
        status: 'CANCELLED',
        cancelledAt: new Date('2027-01-01T13:00:00.000Z')
    };

    const pendingRequestWithRequester = {
        ...pendingRequest,
        requester: {
            username: 'student_01',
            institution: {
                code: 'TEST',
                name: 'Test Institution'
            }
        }
    };

    const reviewableRequest = {
        id: requestId,
        requesterUserId: userId,
        status: 'PENDING',
        requester: {
            ...activeAccount,
            roles: [{role: 'STUDENT'}]
        }
    };

    const accountSelect = {
        status: true,
        emailVerifiedAt: true,
        institutionId: true,
        roles: {
            select: {role: true}
        }
    };

    const requestSelect = {
        id: true,
        status: true,
        createdAt: true,
        reviewedAt: true,
        cancelledAt: true
    };

    const pendingRequestSelect = {
        ...requestSelect,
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
    };

    // Mocked database operations executed within a transaction
    const tx = {
        user: {
            findUnique: vi.fn()
        },
        userRole: {
            create: vi.fn()
        },
        teacherRoleRequest: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            findUniqueOrThrow: vi.fn(),
            updateMany: vi.fn(),
            create: vi.fn()
        },
        auditLog: {
            create: vi.fn()
        }
    };

    // Simulates Prisma transactions without accessing the database
    const prisma = {
        $transaction: vi.fn((operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
    };

    const service = new TeacherRoleRequestService(prisma as unknown as PrismaClient);

    beforeEach(() => {
        vi.resetAllMocks();

        prisma.$transaction.mockImplementation(operation => operation(tx));

        tx.user.findUnique.mockResolvedValue(activeAccount);
        tx.teacherRoleRequest.findFirst.mockResolvedValue(null);
        tx.teacherRoleRequest.findMany.mockResolvedValue([pendingRequest, rejectedRequest]);
        tx.teacherRoleRequest.create.mockResolvedValue(pendingRequest);
        tx.teacherRoleRequest.findUnique.mockResolvedValue(reviewableRequest);
        tx.teacherRoleRequest.findUniqueOrThrow.mockResolvedValue(approvedRequest);
        tx.teacherRoleRequest.updateMany.mockResolvedValue({count: 1});
        tx.userRole.create.mockResolvedValue({userId});
        tx.auditLog.create.mockResolvedValue({
            id: '55555555-5555-4555-8555-555555555555'
        });
    });

    describe('Request creation', () => {

        const eligibleAccounts = [
            {description: 'a user without roles', roles: []},
            {description: 'a student', roles: ['STUDENT']},
            {description: 'an administrator', roles: ['ADMIN']},
            {description: 'a student and administrator', roles: ['STUDENT', 'ADMIN']}
        ] as const;

        it.each(eligibleAccounts)('should accept a request from $description', async ({roles}) => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles: roles.map(role => ({role}))
            });

            await expect(service.requestRole(userId)).resolves.toEqual(pendingRequest);

            expect(tx.teacherRoleRequest.create).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).not.toHaveBeenCalled();
        });

        it('should check the current account state', async () => {
            await service.requestRole(userId);

            expect(tx.user.findUnique).toHaveBeenCalledTimes(1);
            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: userId},
                select: accountSelect
            });
        });

        it('should check only for existing pending requests', async () => {
            await service.requestRole(userId);

            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledTimes(1);
            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledWith({
                where: {
                    requesterUserId: userId,
                    status: 'PENDING'
                },
                select: {id: true}
            });
        });

        it('should persist the request and return only the selected fields', async () => {
            const result = await service.requestRole(userId);

            expect(result).toEqual(pendingRequest);
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledWith({
                data: {
                    requesterUserId: userId
                },
                select: requestSelect
            });

            expect(tx.userRole.create).not.toHaveBeenCalled();

            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it('should reject a request when the user already has the teacher role', async () => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles: [{role: 'STUDENT'}, {role: 'TEACHER'}]
            });

            await expect(service.requestRole(userId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED'));

            expect(tx.teacherRoleRequest.findFirst).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
        });

        it('should reject a request when another request is pending', async () => {
            tx.teacherRoleRequest.findFirst.mockResolvedValueOnce({id: requestId});

            await expect(service.requestRole(userId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_PENDING'));

            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
        });
    });

    describe('Account eligibility', () => {

        const ineligibleAccounts = [
            {description: 'a nonexistent account', account: null},
            {
                description: 'an account pending verification',
                account: {...activeAccount, status: 'PENDING_VERIFICATION', emailVerifiedAt: null}
            },
            {
                description: 'a suspended account',
                account: {...activeAccount, status: 'SUSPENDED'}
            },
            {
                description: 'a deactivated account',
                account: {...activeAccount, status: 'DEACTIVATED'}
            },
            {
                description: 'an account without email verification',
                account: {...activeAccount, emailVerifiedAt: null}
            }
        ];

        it.each(ineligibleAccounts)('should reject request creation for $description', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            await expect(service.requestRole(userId))
                .rejects.toThrow(new TeacherRoleRequestError('AUTHENTICATION_REQUIRED'));

            expect(tx.teacherRoleRequest.findFirst).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
        });

        it.each(ineligibleAccounts)('should reject history retrieval for $description', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            await expect(service.listOwnRequests(userId))
                .rejects.toThrow(new TeacherRoleRequestError('AUTHENTICATION_REQUIRED'));

            expect(tx.teacherRoleRequest.findMany).not.toHaveBeenCalled();
        });

        it.each(ineligibleAccounts)('should reject pending request retrieval for $description', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            await expect(service.listPendingRequests(reviewerId))
                .rejects.toThrow(new TeacherRoleRequestError('AUTHENTICATION_REQUIRED'));

            expect(tx.teacherRoleRequest.findMany).not.toHaveBeenCalled();
        });

        it.each(ineligibleAccounts)('should reject request review for $description', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('AUTHENTICATION_REQUIRED'));

            expect(tx.teacherRoleRequest.findUnique).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });
    });

    describe('Request history', () => {

        it('should retrieve only the authenticated user requests', async () => {
            await expect(service.listOwnRequests(userId))
                .resolves.toEqual([pendingRequest, rejectedRequest]);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: userId},
                select: accountSelect
            });

            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledTimes(1);
            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledWith({
                where: {requesterUserId: userId},
                orderBy: [
                    {createdAt: 'desc'}, {id: 'desc'}
                ],
                select: requestSelect
            });

            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();

            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it('should include cancelled requests in the request history', async () => {
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([cancelledRequest]);

            await expect(service.listOwnRequests(userId)).resolves.toEqual([cancelledRequest]);
        });

        it('should return an empty history when no requests exist', async () => {
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([]);

            await expect(service.listOwnRequests(userId)).resolves.toEqual([]);
        });

        it('should allow teachers to retrieve their previous requests', async () => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles: [{role: 'TEACHER'}]
            });

            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([
                approvedRequest, rejectedRequest
            ]);

            await expect(service.listOwnRequests(userId))
                .resolves.toEqual([approvedRequest, rejectedRequest]);
        });
    });

    describe('Reviewer permissions', () => {

        const unauthorizedAccounts = [
            {description: 'a user without roles', roles: []},
            {description: 'a student', roles: [{role: 'STUDENT'}]}
        ];

        it.each(unauthorizedAccounts)('should prevent $description from listing pending requests', async ({roles}) => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles
            });

            await expect(service.listPendingRequests(reviewerId))
                .rejects.toThrow(new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS'));

            expect(tx.teacherRoleRequest.findMany).not.toHaveBeenCalled();
        });

        it.each(unauthorizedAccounts)('should prevent $description from reviewing requests', async ({roles}) => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS'));

            expect(tx.teacherRoleRequest.findUnique).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });
    });

    describe('Pending request retrieval', () => {

        it('should allow administrators to retrieve pending requests across institutions', async () => {
            tx.user.findUnique.mockResolvedValueOnce(administratorAccount);
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([pendingRequestWithRequester]);

            await expect(service.listPendingRequests(reviewerId))
                .resolves.toEqual([pendingRequestWithRequester]);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: reviewerId},
                select: accountSelect
            });

            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledWith({
                where: {
                    status: 'PENDING',
                    requesterUserId: {not: reviewerId}
                },
                orderBy: [
                    {createdAt: 'asc'}, {id: 'asc'}
                ],
                select: pendingRequestSelect
            });
        });

        it('should restrict teachers to requests from their own institution', async () => {
            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([pendingRequestWithRequester]);

            await expect(service.listPendingRequests(reviewerId))
                .resolves.toEqual([pendingRequestWithRequester]);

            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledWith({
                where: {
                    status: 'PENDING',
                    requesterUserId: {not: reviewerId},
                    requester: {
                        institutionId
                    }
                },
                orderBy: [
                    {createdAt: 'asc'}, {id: 'asc'}
                ],
                select: pendingRequestSelect
            });
        });

        it('should apply administrator permissions when the reviewer also has the teacher role', async () => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles: [{role: 'TEACHER'}, {role: 'ADMIN'}]
            });

            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([]);

            await expect(service.listPendingRequests(reviewerId)).resolves.toEqual([]);

            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledWith({
                where: {
                    status: 'PENDING',
                    requesterUserId: {not: reviewerId}
                },
                orderBy: [
                    {createdAt: 'asc'}, {id: 'asc'}
                ],
                select: pendingRequestSelect
            });
        });

        it('should return an empty list when no pending requests exist', async () => {
            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([]);

            await expect(service.listPendingRequests(reviewerId))
                .resolves.toEqual([]);
        });

        it('should retrieve pending requests without modifying database records', async () => {
            tx.user.findUnique.mockResolvedValueOnce(administratorAccount);
            tx.teacherRoleRequest.findMany.mockResolvedValueOnce([pendingRequestWithRequester]);

            await service.listPendingRequests(reviewerId);

            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();

            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });
    });

    describe('Request review', () => {

        beforeEach(() => {
            tx.user.findUnique.mockResolvedValue(teacherAccount);
        });

        it('should allow a teacher to approve a request from their own institution', async () => {
            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .resolves.toEqual(approvedRequest);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: reviewerId},
                select: accountSelect
            });

            expect(tx.teacherRoleRequest.findUnique).toHaveBeenCalledWith({
                where: {id: requestId},
                select: {
                    id: true,
                    requesterUserId: true,
                    status: true,
                    requester: {
                        select: accountSelect
                    }
                }
            });

            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledWith({
                where: {
                    id: requestId,
                    status: 'PENDING'
                },
                data: {
                    status: 'APPROVED',
                    reviewerUserId: reviewerId,
                    reviewedAt: expect.any(Date)
                }
            });

            expect(tx.userRole.create).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).toHaveBeenCalledWith({
                data: {
                    userId,
                    role: 'TEACHER'
                },
                select: {userId: true}
            });

            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).toHaveBeenCalledWith({
                data: {
                    actorUserId: reviewerId,
                    action: 'TEACHER_ROLE_REQUEST_APPROVED',
                    targetType: 'TeacherRoleRequest',
                    targetId: requestId,
                    outcome: 'SUCCESS'
                },
                select: {id: true}
            });

            expect(tx.teacherRoleRequest.findUniqueOrThrow).toHaveBeenCalledWith({
                where: {id: requestId},
                select: requestSelect
            });

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it('should allow an administrator to approve a request from another institution', async () => {
            tx.user.findUnique.mockResolvedValueOnce(administratorAccount);

            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: {
                    ...reviewableRequest.requester,
                    institutionId: otherInstitutionId
                }
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .resolves.toEqual(approvedRequest);

            expect(tx.userRole.create).toHaveBeenCalledWith({
                data: {
                    userId,
                    role: 'TEACHER'
                },
                select: {userId: true}
            });
        });

        it('should allow a reviewer with both roles to review requests across institutions', async () => {
            tx.user.findUnique.mockResolvedValueOnce({
                ...activeAccount,
                roles: [{role: 'TEACHER'}, {role: 'ADMIN'}]
            });

            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: {
                    ...reviewableRequest.requester,
                    institutionId: otherInstitutionId
                }
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .resolves.toEqual(approvedRequest);

            expect(tx.userRole.create).toHaveBeenCalledTimes(1);
        });

        it('should reject a request without granting the teacher role', async () => {
            tx.teacherRoleRequest.findUniqueOrThrow.mockResolvedValueOnce(reviewedRejection);

            await expect(service.reviewRequest(reviewerId, requestId, 'REJECTED'))
                .resolves.toEqual(reviewedRejection);

            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledWith({
                where: {
                    id: requestId,
                    status: 'PENDING'
                },
                data: {
                    status: 'REJECTED',
                    reviewerUserId: reviewerId,
                    reviewedAt: expect.any(Date)
                }
            });

            expect(tx.userRole.create).not.toHaveBeenCalled();

            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).toHaveBeenCalledWith({
                data: {
                    actorUserId: reviewerId,
                    action: 'TEACHER_ROLE_REQUEST_REJECTED',
                    targetType: 'TeacherRoleRequest',
                    targetId: requestId,
                    outcome: 'SUCCESS'
                },
                select: {id: true}
            });

            expect(tx.teacherRoleRequest.findUniqueOrThrow).toHaveBeenCalledWith({
                where: {id: requestId},
                select: requestSelect
            });
        });

        it.each(['APPROVED', 'REJECTED'] as const)('should prevent teachers from reviewing requests from another institution with decision %s', async decision => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: {
                    ...reviewableRequest.requester,
                    institutionId: otherInstitutionId
                }
            });

            await expect(service.reviewRequest(reviewerId, requestId, decision))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_FOUND'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each([
            {description: 'a teacher', account: teacherAccount},
            {description: 'an administrator', account: administratorAccount}
        ])('should prevent $description from reviewing their own request', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requesterUserId: reviewerId,
                requester: account
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should reject a review when the requested record does not exist', async () => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce(null);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_FOUND'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each(['APPROVED', 'REJECTED'])('should prevent further reviews of a request with status %s', async status => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                status
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_REVIEWED'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each(['APPROVED', 'REJECTED'] as const)('should prevent the %s decision on a cancelled request', async decision => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                status: 'CANCELLED'
            });

            await expect(service.reviewRequest(reviewerId, requestId, decision))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        const unavailableRequesters = [
            {
                description: 'a requester pending verification',
                account: {
                    ...reviewableRequest.requester,
                    status: 'PENDING_VERIFICATION',
                    emailVerifiedAt: null
                }
            },
            {
                description: 'a suspended requester',
                account: {
                    ...reviewableRequest.requester,
                    status: 'SUSPENDED'
                }
            },
            {
                description: 'a deactivated requester',
                account: {
                    ...reviewableRequest.requester,
                    status: 'DEACTIVATED'
                }
            },
            {
                description: 'a requester without email verification',
                account: {
                    ...reviewableRequest.requester,
                    emailVerifiedAt: null
                }
            }
        ];

        it.each(unavailableRequesters)('should prevent approval for $description', async ({account}) => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: account
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUESTER_UNAVAILABLE'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each(unavailableRequesters)('should allow rejection for $description', async ({account}) => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: account
            });

            tx.teacherRoleRequest.findUniqueOrThrow.mockResolvedValueOnce(reviewedRejection);

            await expect(service.reviewRequest(reviewerId, requestId, 'REJECTED'))
                .resolves.toEqual(reviewedRejection);

            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
        });

        it('should prevent approval when the requester already has the teacher role', async () => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: {
                    ...reviewableRequest.requester,
                    roles: [{role: 'STUDENT'}, {role: 'TEACHER'}]
                }
            });

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should allow rejection when the requester already has the teacher role', async () => {
            tx.teacherRoleRequest.findUnique.mockResolvedValueOnce({
                ...reviewableRequest,
                requester: teacherAccount
            });

            tx.teacherRoleRequest.findUniqueOrThrow.mockResolvedValueOnce(reviewedRejection);

            await expect(service.reviewRequest(reviewerId, requestId, 'REJECTED'))
                .resolves.toEqual(reviewedRejection);

            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
        });

        it('should not grant the teacher role if the request has been reviewed or cancelled concurrently', async () => {
            tx.teacherRoleRequest.updateMany.mockResolvedValueOnce({count: 0});

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING'));

            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.findUniqueOrThrow).not.toHaveBeenCalled();
        });
    });

    describe('Request cancellation', () => {

        beforeEach(() => {
            tx.teacherRoleRequest.findFirst.mockResolvedValue({id: requestId, status: 'PENDING'});
            tx.teacherRoleRequest.findUniqueOrThrow.mockResolvedValue(cancelledRequest);
        });

        it.each([
            {description: 'a user without roles', roles: []},
            {description: 'a student', roles: [{role: 'STUDENT'}]},
            {description: 'a teacher', roles: [{role: 'TEACHER'}]},
            {description: 'an administrator', roles: [{role: 'ADMIN'}]}
        ])('should allow $description to cancel their own pending request', async ({roles}) => {
            tx.user.findUnique.mockResolvedValueOnce({...activeAccount, roles});

            await expect(service.cancelRequest(userId, requestId)).resolves.toEqual(cancelledRequest);

            expect(tx.user.findUnique).toHaveBeenCalledWith({
                where: {id: userId},
                select: accountSelect
            });
            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledWith({
                where: {id: requestId, requesterUserId: userId},
                select: {id: true, status: true}
            });
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledWith({
                where: {id: requestId, requesterUserId: userId, status: 'PENDING'},
                data: {status: 'CANCELLED', cancelledAt: expect.any(Date)}
            });
            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).toHaveBeenCalledWith({
                data: {
                    actorUserId: userId,
                    action: 'TEACHER_ROLE_REQUEST_CANCELLED',
                    targetType: 'TeacherRoleRequest',
                    targetId: requestId,
                    outcome: 'SUCCESS'
                },
                select: {id: true}
            });
            expect(tx.teacherRoleRequest.findUniqueOrThrow).toHaveBeenCalledWith({
                where: {id: requestId},
                select: requestSelect
            });
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledWith(
                expect.any(Function),
                {isolationLevel: Prisma.TransactionIsolationLevel.Serializable}
            );
        });

        it.each([
            {description: 'a nonexistent account', account: null},
            {description: 'a suspended account', account: {...activeAccount, status: 'SUSPENDED'}},
            {description: 'a deactivated account', account: {...activeAccount, status: 'DEACTIVATED'}},
            {
                description: 'an account pending verification',
                account: {...activeAccount, status: 'PENDING_VERIFICATION', emailVerifiedAt: null}
            },
            {
                description: 'an account without email verification',
                account: {...activeAccount, emailVerifiedAt: null}
            }
        ])('should reject cancellation for $description', async ({account}) => {
            tx.user.findUnique.mockResolvedValueOnce(account);

            await expect(service.cancelRequest(userId, requestId))
                .rejects.toThrow(new TeacherRoleRequestError('AUTHENTICATION_REQUIRED'));

            expect(tx.teacherRoleRequest.findFirst).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should not disclose or cancel requests that do not belong to the user', async () => {
            tx.teacherRoleRequest.findFirst.mockResolvedValueOnce(null);

            await expect(service.cancelRequest(userId, requestId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_FOUND'));

            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledWith({
                where: {id: requestId, requesterUserId: userId},
                select: {id: true, status: true}
            });
            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each(['APPROVED', 'REJECTED', 'CANCELLED'])('should reject cancellation of a request with status %s', async status => {
            tx.teacherRoleRequest.findFirst.mockResolvedValueOnce({id: requestId, status});

            await expect(service.cancelRequest(userId, requestId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING'));

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should reject cancellation if the request is no longer pending at update time', async () => {
            tx.teacherRoleRequest.updateMany.mockResolvedValueOnce({count: 0});

            await expect(service.cancelRequest(userId, requestId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING'));

            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.findUniqueOrThrow).not.toHaveBeenCalled();
        });

        it('should recheck the request after a concurrent database conflict', async () => {
            const conflict = new Prisma.PrismaClientKnownRequestError('Transaction conflict', {
                code: 'P2034',
                clientVersion: 'test'
            });
            tx.teacherRoleRequest.findFirst
                .mockResolvedValueOnce({id: requestId, status: 'PENDING'})
                .mockResolvedValueOnce({id: requestId, status: 'APPROVED'});
            tx.teacherRoleRequest.updateMany.mockRejectedValueOnce(conflict);

            await expect(service.cancelRequest(userId, requestId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_NOT_PENDING'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should propagate audit logging errors without returning a successful cancellation', async () => {
            const error = new Error('Unexpected database error');
            tx.auditLog.create.mockRejectedValueOnce(error);

            await expect(service.cancelRequest(userId, requestId)).rejects.toBe(error);

            expect(tx.teacherRoleRequest.findUniqueOrThrow).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should allow a new request when a previous request is cancelled', async () => {
            await expect(service.cancelRequest(userId, requestId)).resolves.toEqual(cancelledRequest);
            const newRequest = {...pendingRequest, id: '66666666-6666-4666-8666-666666666666'};
            tx.teacherRoleRequest.findFirst.mockResolvedValueOnce(null);
            tx.teacherRoleRequest.create.mockResolvedValueOnce(newRequest);

            await expect(service.requestRole(userId)).resolves.toEqual(newRequest);

            expect(tx.teacherRoleRequest.findFirst).toHaveBeenLastCalledWith({
                where: {requesterUserId: userId, status: 'PENDING'},
                select: {id: true}
            });
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledTimes(1);
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledWith({
                data: {requesterUserId: userId},
                select: requestSelect
            });
        });
    });

    describe('Transaction retry policy', () => {

        const transactionConflict = new Prisma.PrismaClientKnownRequestError('Transaction conflict', {
            code: 'P2034',
            clientVersion: 'test'
        });

        const uniquenessConflict = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: 'test'
        });

        it('should retry request creation after a concurrent database conflict', async () => {
            prisma.$transaction.mockRejectedValueOnce(transactionConflict);

            await expect(service.requestRole(userId)).resolves.toEqual(pendingRequest);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledTimes(1);
        });

        it('should retry request history retrieval after a concurrent database conflict', async () => {
            prisma.$transaction.mockRejectedValueOnce(transactionConflict);

            await expect(service.listOwnRequests(userId))
                .resolves.toEqual([pendingRequest, rejectedRequest]);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledTimes(1);
        });

        it('should recheck pending requests after a concurrent uniqueness conflict', async () => {
            tx.teacherRoleRequest.findFirst
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce({id: requestId});

            tx.teacherRoleRequest.create.mockRejectedValueOnce(uniquenessConflict);

            await expect(service.requestRole(userId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_PENDING'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findFirst).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledTimes(1);
        });

        it('should recheck the account roles after a concurrent database conflict', async () => {
            tx.teacherRoleRequest.create.mockRejectedValueOnce(transactionConflict);

            tx.user.findUnique
                .mockResolvedValueOnce(activeAccount)
                .mockResolvedValueOnce({
                    ...activeAccount,
                    roles: [{role: 'TEACHER'}]
                });

            await expect(service.requestRole(userId))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.create).toHaveBeenCalledTimes(1);
        });

        it('should retry pending request retrieval after a concurrent database conflict', async () => {
            tx.user.findUnique.mockResolvedValue(teacherAccount);
            tx.teacherRoleRequest.findMany.mockResolvedValue([pendingRequestWithRequester]);

            prisma.$transaction.mockRejectedValueOnce(transactionConflict);

            await expect(service.listPendingRequests(reviewerId))
                .resolves.toEqual([pendingRequestWithRequester]);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findMany).toHaveBeenCalledTimes(1);
        });

        it('should retry request review after a concurrent database conflict', async () => {
            tx.user.findUnique.mockResolvedValue(teacherAccount);

            prisma.$transaction.mockRejectedValueOnce(transactionConflict);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .resolves.toEqual(approvedRequest);

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
        });

        it('should recheck the reviewer permissions after a concurrent database conflict', async () => {
            tx.user.findUnique
                .mockResolvedValueOnce(teacherAccount)
                .mockResolvedValueOnce(activeAccount);

            tx.teacherRoleRequest.updateMany.mockRejectedValueOnce(transactionConflict);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('INSUFFICIENT_PERMISSIONS'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should recheck request status after a concurrent database conflict', async () => {
            tx.user.findUnique.mockResolvedValue(teacherAccount);

            tx.teacherRoleRequest.findUnique
                .mockResolvedValueOnce(reviewableRequest)
                .mockResolvedValueOnce({
                    ...reviewableRequest,
                    status: 'APPROVED'
                });

            tx.teacherRoleRequest.updateMany.mockRejectedValueOnce(transactionConflict);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_REQUEST_ALREADY_REVIEWED'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it('should recheck requester roles after a concurrent uniqueness conflict', async () => {
            tx.user.findUnique.mockResolvedValue(teacherAccount);

            tx.teacherRoleRequest.findUnique
                .mockResolvedValueOnce(reviewableRequest)
                .mockResolvedValueOnce({
                    ...reviewableRequest,
                    requester: {
                        ...reviewableRequest.requester,
                        roles: [{role: 'STUDENT'}, {role: 'TEACHER'}]
                    }
                });

            tx.userRole.create.mockRejectedValueOnce(uniquenessConflict);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toThrow(new TeacherRoleRequestError('TEACHER_ROLE_ALREADY_ASSIGNED'));

            expect(prisma.$transaction).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.findUnique).toHaveBeenCalledTimes(2);
            expect(tx.teacherRoleRequest.updateMany).toHaveBeenCalledTimes(1);
            expect(tx.userRole.create).toHaveBeenCalledTimes(1);
            expect(tx.auditLog.create).not.toHaveBeenCalled();
        });

        it.each([
            {code: 'P2034', error: transactionConflict},
            {code: 'P2002', error: uniquenessConflict}
        ])('should reject a transaction after three unsuccessful attempts for $code', async ({error}) => {
            prisma.$transaction.mockRejectedValue(error);

            await expect(service.requestRole(userId)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(3);
        });

        it('should not retry unrelated database errors', async () => {
            const error = new Prisma.PrismaClientKnownRequestError('Unexpected database error', {
                code: 'P2025',
                clientVersion: 'test'
            });

            prisma.$transaction.mockRejectedValueOnce(error);

            await expect(service.requestRole(userId)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });
    });

    describe('Unexpected database errors', () => {

        it.each([
            {description: 'account lookup', mock: tx.user.findUnique},
            {description: 'pending request lookup', mock: tx.teacherRoleRequest.findFirst}
        ])('should prevent request creation if $description fails', async ({mock}) => {
            const error = new Error('Unexpected database error');
            mock.mockRejectedValueOnce(error);

            await expect(service.requestRole(userId)).rejects.toBe(error);

            expect(tx.teacherRoleRequest.create).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate unexpected request creation errors', async () => {
            const error = new Error('Unexpected database error');
            tx.teacherRoleRequest.create.mockRejectedValueOnce(error);

            await expect(service.requestRole(userId)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate unexpected history retrieval errors', async () => {
            const error = new Error('Unexpected database error');
            tx.teacherRoleRequest.findMany.mockRejectedValueOnce(error);

            await expect(service.listOwnRequests(userId)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate unexpected pending request retrieval errors', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.findMany.mockRejectedValueOnce(error);

            await expect(service.listPendingRequests(reviewerId)).rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should prevent review when the request lookup fails', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.findUnique.mockRejectedValueOnce(error);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toBe(error);

            expect(tx.teacherRoleRequest.updateMany).not.toHaveBeenCalled();
            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should prevent role assignment when the request update fails', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.updateMany.mockRejectedValueOnce(error);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toBe(error);

            expect(tx.userRole.create).not.toHaveBeenCalled();
            expect(tx.auditLog.create).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate role assignment errors without recording a successful review', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.userRole.create.mockRejectedValueOnce(error);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toBe(error);

            expect(tx.auditLog.create).not.toHaveBeenCalled();
            expect(tx.teacherRoleRequest.findUniqueOrThrow).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate audit logging errors', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.auditLog.create.mockRejectedValueOnce(error);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toBe(error);

            expect(tx.teacherRoleRequest.findUniqueOrThrow).not.toHaveBeenCalled();
            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });

        it('should propagate errors retrieving the reviewed request', async () => {
            const error = new Error('Unexpected database error');

            tx.user.findUnique.mockResolvedValueOnce(teacherAccount);
            tx.teacherRoleRequest.findUniqueOrThrow.mockRejectedValueOnce(error);

            await expect(service.reviewRequest(reviewerId, requestId, 'APPROVED'))
                .rejects.toBe(error);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        });
    });
});