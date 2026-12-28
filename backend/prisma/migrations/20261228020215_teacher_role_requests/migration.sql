-- CreateEnum
CREATE TYPE "TeacherRoleRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "TeacherRoleRequest" (
    "id" UUID NOT NULL,
    "requesterUserId" UUID NOT NULL,
    "reviewerUserId" UUID,
    "status" "TeacherRoleRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "TeacherRoleRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherRoleRequest_requesterUserId_createdAt_idx" ON "TeacherRoleRequest"("requesterUserId", "createdAt");

-- CreateIndex
CREATE INDEX "TeacherRoleRequest_status_createdAt_idx" ON "TeacherRoleRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "TeacherRoleRequest" ADD CONSTRAINT "TeacherRoleRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherRoleRequest" ADD CONSTRAINT "TeacherRoleRequest_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Teacher role request integrity
ALTER TABLE "TeacherRoleRequest"
  ADD CONSTRAINT teacher_role_request_review_consistent CHECK (
    (
      "status" = 'PENDING'
      AND "reviewerUserId" IS NULL
      AND "reviewedAt" IS NULL
    )
    OR
    (
      "status" IN ('APPROVED', 'REJECTED')
      AND "reviewerUserId" IS NOT NULL
      AND "reviewedAt" IS NOT NULL
    )
  ),
  ADD CONSTRAINT teacher_role_request_no_self_review CHECK (
    "reviewerUserId" IS NULL
    OR "reviewerUserId" <> "requesterUserId"
  ),
  ADD CONSTRAINT teacher_role_request_review_date_valid CHECK (
    "reviewedAt" IS NULL
    OR "reviewedAt" >= "createdAt"
  );

-- Only one pending teacher role request per user
CREATE UNIQUE INDEX teacher_role_request_one_pending_per_user
  ON "TeacherRoleRequest" ("requesterUserId")
  WHERE "status" = 'PENDING';