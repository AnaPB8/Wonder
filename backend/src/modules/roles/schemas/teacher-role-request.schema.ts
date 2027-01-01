import {z} from 'zod';

// Request creation does not require user-provided data
export const createTeacherRoleRequestSchema = z.strictObject({}).optional();

// Validates the request identifier
export const teacherRoleRequestParamsSchema = z.strictObject({
    requestId: z.uuid()
});

// Validates the review decision
export const reviewTeacherRoleRequestSchema = z.strictObject({
    decision: z.enum(['APPROVED', 'REJECTED'])
});

// Request cancellation does not require user-provided data
export const cancelTeacherRoleRequestSchema = z.strictObject({}).optional();