BEGIN;

LOCK TABLE "User", "UserRole" IN SHARE ROW EXCLUSIVE MODE;

-- Validate existing student accounts
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "UserRole" ur
      JOIN "User" u ON u."id" = ur."userId"
     WHERE ur."role" = 'STUDENT'
       AND u."academicIdentifierEnc" IS NULL
  ) THEN
    RAISE EXCEPTION 'Existing students must have an academic identifier';
  END IF;
END $$;

-- Students must have an academic identifier
CREATE OR REPLACE FUNCTION wonder_check_student_academic_identifier() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."role" = 'STUDENT' THEN
    -- Serializes concurrent role assignments and identifier changes
    UPDATE "User"
       SET "academicIdentifierEnc" = "academicIdentifierEnc"
     WHERE "id" = NEW."userId"
       AND "academicIdentifierEnc" IS NOT NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Students must have an academic identifier'
        USING ERRCODE = '23514',
              CONSTRAINT = 'student_academic_identifier_required';
    END IF;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER student_academic_identifier_required
  BEFORE INSERT OR UPDATE OF "userId", "role" ON "UserRole"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_student_academic_identifier();

-- An academic identifier cannot be removed from a student
CREATE OR REPLACE FUNCTION wonder_preserve_student_academic_identifier() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."academicIdentifierEnc" IS NULL AND EXISTS (
    SELECT 1 FROM "UserRole"
     WHERE "userId" = NEW."id"
       AND "role" = 'STUDENT'
  ) THEN
    RAISE EXCEPTION 'The academic identifier of a student cannot be removed'
      USING ERRCODE = '23514',
            CONSTRAINT = 'student_academic_identifier_preserved';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER student_academic_identifier_preserved
  BEFORE UPDATE OF "academicIdentifierEnc" ON "User"
  FOR EACH ROW
  WHEN (OLD."academicIdentifierEnc" IS NOT NULL AND NEW."academicIdentifierEnc" IS NULL)
  EXECUTE FUNCTION wonder_preserve_student_academic_identifier();

COMMIT;