BEGIN;

ALTER TABLE "TeacherRoleRequest"
  ADD COLUMN "cancelledAt" TIMESTAMP(3);

ALTER TABLE "TeacherRoleRequest"
  DROP CONSTRAINT teacher_role_request_review_consistent;

ALTER TABLE "TeacherRoleRequest"
  ADD CONSTRAINT teacher_role_request_review_consistent CHECK (
    (
      "status" = 'PENDING'
      AND "reviewerUserId" IS NULL
      AND "reviewedAt" IS NULL
      AND "cancelledAt" IS NULL
    )
    OR
    (
      "status" IN ('APPROVED', 'REJECTED')
      AND "reviewerUserId" IS NOT NULL
      AND "reviewedAt" IS NOT NULL
      AND "cancelledAt" IS NULL
    )
    OR
    (
      "status" = 'CANCELLED'
      AND "reviewerUserId" IS NULL
      AND "reviewedAt" IS NULL
      AND "cancelledAt" IS NOT NULL
    )
  ),
  ADD CONSTRAINT teacher_role_request_cancel_date_valid CHECK (
    "cancelledAt" IS NULL
    OR "cancelledAt" >= "createdAt"
  );

COMMIT;