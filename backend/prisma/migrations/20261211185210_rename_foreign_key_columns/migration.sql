BEGIN;

-- Rename foreign key columns
ALTER TABLE "Activity"
  RENAME COLUMN "createdById" TO "createdByUserId";

ALTER TABLE "AuditLog"
  RENAME COLUMN "actorId" TO "actorUserId";

ALTER TABLE "Classroom"
  RENAME COLUMN "createdById" TO "createdByUserId";

ALTER TABLE "Grade"
  RENAME COLUMN "gradedById" TO "gradedByUserId";

ALTER TABLE "GradeHistory"
  RENAME COLUMN "changedById" TO "changedByUserId";

ALTER TABLE "GradeItem"
  RENAME COLUMN "categoryId" TO "gradeCategoryId";

ALTER TABLE "Quiz"
  RENAME COLUMN "ownerId" TO "ownerUserId";


-- Rename foreign key constraints
ALTER TABLE "Activity"
  RENAME CONSTRAINT "Activity_createdById_fkey"
  TO "Activity_createdByUserId_fkey";

ALTER TABLE "AuditLog"
  RENAME CONSTRAINT "AuditLog_actorId_fkey"
  TO "AuditLog_actorUserId_fkey";

ALTER TABLE "Classroom"
  RENAME CONSTRAINT "Classroom_createdById_fkey"
  TO "Classroom_createdByUserId_fkey";

ALTER TABLE "Grade"
  RENAME CONSTRAINT "Grade_gradedById_fkey"
  TO "Grade_gradedByUserId_fkey";

ALTER TABLE "GradeHistory"
  RENAME CONSTRAINT "GradeHistory_changedById_fkey"
  TO "GradeHistory_changedByUserId_fkey";

ALTER TABLE "GradeItem"
  RENAME CONSTRAINT "GradeItem_categoryId_fkey"
  TO "GradeItem_gradeCategoryId_fkey";

ALTER TABLE "Quiz"
  RENAME CONSTRAINT "Quiz_ownerId_fkey"
  TO "Quiz_ownerUserId_fkey";


-- Update institution consistency function
CREATE OR REPLACE FUNCTION wonder_check_same_institution() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE user_inst uuid; class_inst uuid; uid uuid;
BEGIN
  IF TG_TABLE_NAME = 'Classroom' THEN
    uid := NEW."createdByUserId";
    class_inst := NEW."institutionId";
  ELSE -- ClassroomMember
    uid := NEW."userId";
    SELECT "institutionId" INTO class_inst FROM "Classroom" WHERE "id" = NEW."classroomId";
  END IF;
  SELECT "institutionId" INTO user_inst FROM "User" WHERE "id" = uid;
  IF user_inst IS DISTINCT FROM class_inst THEN
    RAISE EXCEPTION 'The user and the class belong to different institutions';
  END IF;
  RETURN NEW;
END $$;


-- Update grade item classroom consistency function
CREATE OR REPLACE FUNCTION wonder_check_grade_item_classroom() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "GradeCategory"
                  WHERE "id" = NEW."gradeCategoryId" AND "classroomId" = NEW."classroomId") THEN
    RAISE EXCEPTION 'The category does not belong to the class of the column';
  END IF;
  IF NEW."activityId" IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM "Activity"
        WHERE "id" = NEW."activityId" AND "classroomId" = NEW."classroomId") THEN
    RAISE EXCEPTION 'The activity does not belong to the class of the column';
  END IF;
  RETURN NEW;
END $$;

COMMIT;