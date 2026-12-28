/*
  Warnings:

  - A unique constraint covering the columns `[institutionId,emailHash]` on the table `User` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `emailHashKeyId` to the `User` table without a default value. This is not possible if the table is not empty.
  - Added the required column `encryptionKeyId` to the `User` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'PENDING_VERIFICATION';

-- DropIndex
DROP INDEX "User_emailHash_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "academicIdentifierHashKeyId" TEXT,
ADD COLUMN     "emailHashKeyId" TEXT NOT NULL,
ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "encryptionKeyId" TEXT NOT NULL,
ADD COLUMN     "institutionVerifiedAt" TIMESTAMP(3),
ALTER COLUMN "status" SET DEFAULT 'PENDING_VERIFICATION';

-- CreateIndex
CREATE UNIQUE INDEX "User_institutionId_emailHash_key" ON "User"("institutionId", "emailHash");


-- =============================================================================
-- WONDER: ADDITIONAL USER INTEGRITY AND SECURITY CONSTRAINTS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- CHECK CONSTRAINTS
-- -----------------------------------------------------------------------------

-- Users
ALTER TABLE "User"
  ADD CONSTRAINT user_encryption_key_id_not_empty CHECK (char_length(btrim("encryptionKeyId")) > 0),
  ADD CONSTRAINT user_email_hash_key_id_not_empty CHECK (char_length(btrim("emailHashKeyId")) > 0),
  ADD CONSTRAINT user_academic_identifier_hash_key_id_not_empty CHECK (
    "academicIdentifierHashKeyId" IS NULL OR char_length(btrim("academicIdentifierHashKeyId")) > 0),
  ADD CONSTRAINT user_email_hash_length CHECK (octet_length("emailHash") = 32),
  ADD CONSTRAINT user_academic_identifier_hash_length CHECK (
    "academicIdentifierHash" IS NULL OR octet_length("academicIdentifierHash") = 32),
  ADD CONSTRAINT user_email_enc_length CHECK (octet_length("emailEnc") > 29),
  ADD CONSTRAINT user_academic_identifier_enc_length CHECK (
    "academicIdentifierEnc" IS NULL OR octet_length("academicIdentifierEnc") > 29),
  ADD CONSTRAINT user_wrapped_encryption_key_not_empty CHECK (octet_length("wrappedEncryptionKey") > 0),
  ADD CONSTRAINT user_academic_identifier_consistent CHECK (
    (
      "academicIdentifierEnc" IS NULL
      AND "academicIdentifierHash" IS NULL
      AND "academicIdentifierHashKeyId" IS NULL
    )
    OR
    (
      "academicIdentifierEnc" IS NOT NULL
      AND "academicIdentifierHash" IS NOT NULL
      AND "academicIdentifierHashKeyId" IS NOT NULL
    )
  ),
  ADD CONSTRAINT user_active_verification_consistent CHECK (
    "status" <> 'ACTIVE'
    OR (
      "emailVerifiedAt" IS NOT NULL
      AND "institutionVerifiedAt" IS NOT NULL
    )
  );


-- -----------------------------------------------------------------------------
-- TRIGGERS
-- -----------------------------------------------------------------------------

-- A user's identifier cannot be changed because it is part
-- of the authenticated context used for cryptographic operations.
CREATE OR REPLACE FUNCTION wonder_forbid_user_id_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id" THEN
    RAISE EXCEPTION 'The user identifier cannot be changed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER user_id_immutable
  BEFORE UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_user_id_change();
