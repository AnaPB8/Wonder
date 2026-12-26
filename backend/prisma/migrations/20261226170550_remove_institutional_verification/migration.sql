BEGIN;

-- Removes the previous account activation constraint
ALTER TABLE "User"
  DROP CONSTRAINT user_active_verification_consistent;

-- Prevents automatic activation of pending privileged accounts
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "User" AS u
    INNER JOIN "UserRole" AS r ON r."userId" = u."id"
    WHERE u."status" = 'PENDING_VERIFICATION'
      AND u."emailVerifiedAt" IS NOT NULL
      AND r."role" IN ('TEACHER', 'ADMIN')
  ) THEN
    RAISE EXCEPTION 'Pending privileged accounts require review before migration';
  END IF;
END $$;

-- Revokes sessions belonging to accounts awaiting verification
DELETE FROM "AuthSession" AS s
USING "User" AS u
WHERE s."userId" = u."id"
  AND u."status" = 'PENDING_VERIFICATION';

-- Activates pending accounts that have already verified their email
UPDATE "User"
SET "status" = 'ACTIVE'
WHERE "status" = 'PENDING_VERIFICATION'
  AND "emailVerifiedAt" IS NOT NULL;

-- Removes institutional verification and enforces the new activation policy
ALTER TABLE "User"
  DROP COLUMN "institutionVerifiedAt",
  ADD CONSTRAINT user_active_verification_consistent CHECK (
    "status" <> 'ACTIVE'
    OR "emailVerifiedAt" IS NOT NULL
  ),
  ADD CONSTRAINT user_pending_verification_consistent CHECK (
    "status" <> 'PENDING_VERIFICATION'
    OR "emailVerifiedAt" IS NULL
  );

COMMIT;