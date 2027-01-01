-- =============================================================================
-- WONDER: INTEGRITY AND SECURITY CONSTRAINTS AND RULES
-- Cannot be expressed in schema.prisma.
-- Reference file for custom database constraints, indexes and triggers.
-- Changes must be incorporated into their corresponding Prisma migrations.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. APPEND-ONLY TABLES
--    Grade history, coin transactions, audit logs and the primary administrator
--    designation cannot be updated or deleted through ordinary row operations.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION wonder_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The table % is append-only: its rows cannot be modified or deleted', TG_TABLE_NAME;
END $$;

CREATE TRIGGER grade_history_append_only
  BEFORE UPDATE OR DELETE ON "GradeHistory"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_mutation();

CREATE TRIGGER coin_transaction_append_only
  BEFORE UPDATE OR DELETE ON "CoinTransaction"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_mutation();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_mutation();

-- Protects the primary administrator designation
CREATE TRIGGER primary_administrator_append_only
  BEFORE UPDATE OR DELETE ON "PrimaryAdministrator"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_mutation();


-- -----------------------------------------------------------------------------
-- 2. CHECK CONSTRAINTS: rules about a single row
-- -----------------------------------------------------------------------------


-- Users
ALTER TABLE "User"
  ADD CONSTRAINT user_coins_non_negative CHECK ("coins" >= 0),
  ADD CONSTRAINT user_username_length CHECK (char_length("username") BETWEEN 3 AND 30),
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
    OR "emailVerifiedAt" IS NOT NULL
  ),
  ADD CONSTRAINT user_pending_verification_consistent CHECK (
    "status" <> 'PENDING_VERIFICATION'
    OR "emailVerifiedAt" IS NULL
  );

-- Email verification tokens
ALTER TABLE "EmailVerificationToken"
  ADD CONSTRAINT email_verification_token_hash_length CHECK (octet_length("tokenHash") = 32),
  ADD CONSTRAINT email_verification_token_expiration_valid CHECK ("expiresAt" > "createdAt");

-- Authentication sessions
ALTER TABLE "AuthSession"
  ADD CONSTRAINT auth_session_token_hash_length CHECK (octet_length("tokenHash") = 32),
  ADD CONSTRAINT auth_session_expiration_valid CHECK ("expiresAt" > "createdAt"),
  ADD CONSTRAINT auth_session_activity_valid CHECK (
    "lastActivityAt" >= "createdAt"
    AND "lastActivityAt" < "expiresAt"
  );

-- Primary administrator
ALTER TABLE "PrimaryAdministrator"
  ADD CONSTRAINT primary_administrator_singleton CHECK ("id" = 1),
  ADD CONSTRAINT primary_administrator_role_valid CHECK ("role" = 'ADMIN');

-- Teacher role requests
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
  ADD CONSTRAINT teacher_role_request_no_self_review CHECK (
    "reviewerUserId" IS NULL
    OR "reviewerUserId" <> "requesterUserId"
  ),
  ADD CONSTRAINT teacher_role_request_review_date_valid CHECK (
    "reviewedAt" IS NULL
    OR "reviewedAt" >= "createdAt"
  ),
  ADD CONSTRAINT teacher_role_request_cancel_date_valid CHECK (
    "cancelledAt" IS NULL
    OR "cancelledAt" >= "createdAt"
  );

-- Classrooms
ALTER TABLE "Classroom"
  ADD CONSTRAINT classroom_academic_year_format CHECK ("academicYear" ~ '^\d{4}/\d{4}$'); -- "2026/2027"

-- Quizzes
ALTER TABLE "Question"
  ADD CONSTRAINT question_points_positive   CHECK ("points" > 0),
  ADD CONSTRAINT question_position_positive CHECK ("position" >= 1);

ALTER TABLE "AnswerOption"
  ADD CONSTRAINT answer_option_position_positive CHECK ("position" >= 1);

-- Activities
ALTER TABLE "Activity"
  ADD CONSTRAINT activity_time_limit_positive CHECK ("timeLimitSeconds" IS NULL OR "timeLimitSeconds" > 0),
  ADD CONSTRAINT activity_max_attempts_valid  CHECK ("maxAttempts" IS NULL OR "maxAttempts" >= 1),
  ADD CONSTRAINT activity_coins_non_negative  CHECK ("participationCoins" >= 0 AND "performanceCoinsMax" >= 0);

-- Attempts
ALTER TABLE "Attempt"
  ADD CONSTRAINT attempt_number_positive      CHECK ("attemptNumber" >= 1),
  ADD CONSTRAINT attempt_score_non_negative   CHECK ("score" IS NULL OR "score" >= 0),
  -- An in-progress attempt has no submission date and a submitted one does.
  -- An expired attempt ran out of time, so it may or may not have one.
  ADD CONSTRAINT attempt_submitted_consistent CHECK (
       ("status" = 'IN_PROGRESS' AND "submittedAt" IS NULL)
    OR ("status" = 'SUBMITTED'   AND "submittedAt" IS NOT NULL)
    OR  "status" = 'EXPIRED');

-- Grades
ALTER TABLE "GradeCategory"
  ADD CONSTRAINT grade_category_weight_non_negative CHECK ("weight" >= 0);

ALTER TABLE "GradeItem"
  ADD CONSTRAINT grade_item_max_positive    CHECK ("maxGrade" > 0),
  ADD CONSTRAINT grade_item_weight_positive CHECK ("weight" > 0),
  -- An ACTIVITY column has an activity; an EXTERNAL one does not.
  ADD CONSTRAINT grade_item_kind_consistent CHECK (("kind" = 'ACTIVITY') = ("activityId" IS NOT NULL));

ALTER TABLE "Grade"
  ADD CONSTRAINT grade_value_non_negative CHECK ("value" IS NULL OR "value" >= 0),
  -- An AUTO grade comes from an attempt; a MANUAL or IMPORT one was set by someone.
  ADD CONSTRAINT grade_auto_has_attempt   CHECK ("source" <> 'AUTO' OR "attemptId" IS NOT NULL),
  ADD CONSTRAINT grade_manual_has_grader  CHECK ("source" = 'AUTO' OR "gradedByUserId" IS NOT NULL);

ALTER TABLE "GradeHistory"
  -- A manual change requires a reason.
  ADD CONSTRAINT grade_history_manual_reason CHECK (
    "source" <> 'MANUAL' OR ("reason" IS NOT NULL AND char_length(btrim("reason")) >= 5));

-- Game
ALTER TABLE "ShopItem"
  ADD CONSTRAINT shop_item_price_positive  CHECK ("price" IS NULL OR "price" > 0),
  -- Equippable items have a slot, boosters do not.
  ADD CONSTRAINT shop_item_slot_consistent CHECK (("category" = 'BOOSTER') = ("slot" IS NULL));

ALTER TABLE "Inventory"
  ADD CONSTRAINT inventory_quantity_non_negative CHECK ("quantity" >= 0);

ALTER TABLE "CoinTransaction"
  ADD CONSTRAINT coin_amount_non_zero         CHECK ("amount" <> 0),
  ADD CONSTRAINT coin_balance_non_negative    CHECK ("balanceAfter" >= 0),
  -- Each reason has its own form.
  ADD CONSTRAINT coin_reason_consistent CHECK (
       ("reason" IN ('PARTICIPATION', 'PERFORMANCE') AND "amount" > 0 AND "attemptId" IS NOT NULL)
    OR ("reason" = 'PURCHASE'         AND "amount" < 0 AND "shopItemId" IS NOT NULL)
    OR ("reason" = 'ADMIN_ADJUSTMENT'));


-- -----------------------------------------------------------------------------
-- 3. UNIQUE PARTIAL INDEXES: uniqueness with conditions
-- -----------------------------------------------------------------------------

-- Only one pending teacher role request per user
CREATE UNIQUE INDEX teacher_role_request_one_pending_per_user
  ON "TeacherRoleRequest" ("requesterUserId")
  WHERE "status" = 'PENDING';

-- Just one in-progress attempt per student and activity
CREATE UNIQUE INDEX attempt_one_in_progress
  ON "Attempt" ("activityId", "studentId")
  WHERE "status" = 'IN_PROGRESS';

-- At most one reward for participation and one for performance per attempt.
CREATE UNIQUE INDEX coin_one_reward_per_attempt
  ON "CoinTransaction" ("attemptId", "reason")
  WHERE "reason" IN ('PARTICIPATION', 'PERFORMANCE');

-- Just one object equipped per slot. The slot is in ShopItem,
-- so this rule is checked with a trigger (section 4).


-- -----------------------------------------------------------------------------
-- 4. TRIGGERS: rules that look to other tables or rows
-- -----------------------------------------------------------------------------

-- 4.1 Grade does not exceed its column maximum.
CREATE OR REPLACE FUNCTION wonder_check_grade_max() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE max_grade numeric;
BEGIN
  SELECT "maxGrade" INTO max_grade FROM "GradeItem" WHERE "id" = NEW."gradeItemId";
  IF NEW."value" IS NOT NULL AND NEW."value" > max_grade THEN
    RAISE EXCEPTION 'The grade % exceeds the column maximum (%)', NEW."value", max_grade;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER grade_value_within_max
  BEFORE INSERT OR UPDATE OF "value", "gradeItemId" ON "Grade"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_grade_max();

-- A column's maximum cannot be lowered below a grade it already contains.
CREATE OR REPLACE FUNCTION wonder_check_max_grade_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Grade"
              WHERE "gradeItemId" = NEW."id" AND "value" > NEW."maxGrade") THEN
    RAISE EXCEPTION 'The column maximum cannot be lower than its existing grades';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER grade_item_max_not_below_grades
  BEFORE UPDATE OF "maxGrade" ON "GradeItem"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_max_grade_change();

-- 4.2 Accounts, classes and institutions.
--     No one can create a class from another institution or enter it.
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

CREATE TRIGGER classroom_creator_same_institution
  BEFORE INSERT OR UPDATE OF "institutionId", "createdByUserId" ON "Classroom"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_same_institution();

CREATE TRIGGER classroom_member_same_institution
  BEFORE INSERT OR UPDATE OF "userId", "classroomId" ON "ClassroomMember"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_same_institution();

-- An account or a classroom never moves to another institution.
-- A person who joins another institution gets a new account there.
CREATE OR REPLACE FUNCTION wonder_forbid_institution_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."institutionId" IS DISTINCT FROM OLD."institutionId" THEN
    RAISE EXCEPTION 'The institution of a % cannot be changed', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER user_institution_immutable
  BEFORE UPDATE OF "institutionId" ON "User"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_institution_change();

CREATE TRIGGER classroom_institution_immutable
  BEFORE UPDATE OF "institutionId" ON "Classroom"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_institution_change();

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

-- 4.3 Locked quizzes.
--     a) A quiz is locked as soon as one of its activities leaves DRAFT.
--        While the activity is a draft, the quiz can still be edited.
CREATE OR REPLACE FUNCTION wonder_lock_quiz_on_activity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" <> 'DRAFT' THEN
    UPDATE "Quiz" SET "lockedAt" = now() WHERE "id" = NEW."quizId" AND "lockedAt" IS NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER activity_locks_quiz
  AFTER INSERT OR UPDATE OF "status" ON "Activity"
  FOR EACH ROW EXECUTE FUNCTION wonder_lock_quiz_on_activity();

--        An activity can only change its quiz while it is still a draft.
CREATE OR REPLACE FUNCTION wonder_forbid_activity_quiz_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."quizId" IS DISTINCT FROM OLD."quizId" AND OLD."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'The quiz of an activity cannot be changed once it has left DRAFT';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER activity_quiz_fixed
  BEFORE UPDATE OF "quizId" ON "Activity"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_activity_quiz_change();

--     b) A locked quiz cannot be unlocked or deleted.
CREATE OR REPLACE FUNCTION wonder_protect_locked_quiz() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."lockedAt" IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'An already used quiz cannot be deleted';
    ELSIF NEW."lockedAt" IS DISTINCT FROM OLD."lockedAt" THEN
      RAISE EXCEPTION 'An already used quiz cannot be unlocked: duplicate it to change it';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER quiz_locked_protection
  BEFORE UPDATE OR DELETE ON "Quiz"
  FOR EACH ROW EXECUTE FUNCTION wonder_protect_locked_quiz();

--     c) Questions, options and translations of a locked quiz cannot be changed.
CREATE OR REPLACE FUNCTION wonder_forbid_locked_quiz_content() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE row_data record; locked timestamptz;
BEGIN
  row_data := COALESCE(NEW, OLD);
  IF TG_TABLE_NAME IN ('Question', 'QuizTranslation') THEN
    SELECT q."lockedAt" INTO locked FROM "Quiz" q WHERE q."id" = row_data."quizId";
  ELSIF TG_TABLE_NAME IN ('AnswerOption', 'QuestionTranslation') THEN
    SELECT q."lockedAt" INTO locked
      FROM "Question" qu JOIN "Quiz" q ON q."id" = qu."quizId"
     WHERE qu."id" = row_data."questionId";
  ELSE -- AnswerOptionTranslation
    SELECT q."lockedAt" INTO locked
      FROM "AnswerOption" ao
      JOIN "Question" qu ON qu."id" = ao."questionId"
      JOIN "Quiz" q      ON q."id"  = qu."quizId"
     WHERE ao."id" = row_data."answerOptionId";
  END IF;
  IF locked IS NOT NULL THEN
    RAISE EXCEPTION 'The quiz has already been used: duplicate it to change it';
  END IF;
  RETURN row_data;
END $$;

CREATE TRIGGER question_locked
  BEFORE INSERT OR UPDATE OR DELETE ON "Question"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_locked_quiz_content();
CREATE TRIGGER quiz_translation_locked
  BEFORE INSERT OR UPDATE OR DELETE ON "QuizTranslation"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_locked_quiz_content();
CREATE TRIGGER answer_option_locked
  BEFORE INSERT OR UPDATE OR DELETE ON "AnswerOption"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_locked_quiz_content();
CREATE TRIGGER question_translation_locked
  BEFORE INSERT OR UPDATE OR DELETE ON "QuestionTranslation"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_locked_quiz_content();
CREATE TRIGGER answer_option_translation_locked
  BEFORE INSERT OR UPDATE OR DELETE ON "AnswerOptionTranslation"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_locked_quiz_content();


-- 4.4 Answers.
--     a) Answers can only be added, changed or removed while the attempt is
--        in progress and before its deadline.
--     b) The marked option belongs to the quiz of that activity.
--     c) Single-choice and true/false questions accept only one option.
CREATE OR REPLACE FUNCTION wonder_check_answer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  row_data       record;
  attempt_status text;
  attempt_deadline timestamptz;
  question_id    uuid;
  question_type  text;
BEGIN
  row_data := COALESCE(NEW, OLD);

  -- Locks the attempt row, so two simultaneous answers are checked one after the other.
  SELECT "status"::text, "deadlineAt" INTO attempt_status, attempt_deadline
    FROM "Attempt" WHERE "id" = row_data."attemptId" FOR UPDATE;

  IF attempt_status <> 'IN_PROGRESS' THEN
    RAISE EXCEPTION 'Answers cannot be changed once the attempt is finished';
  END IF;
  IF attempt_deadline IS NOT NULL AND now() > attempt_deadline THEN
    RAISE EXCEPTION 'The time limit for this attempt has passed';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT qu."id", qu."type"::text INTO question_id, question_type
    FROM "Attempt" a
    JOIN "Activity" act    ON act."id" = a."activityId"
    JOIN "Question" qu     ON qu."quizId" = act."quizId"
    JOIN "AnswerOption" ao ON ao."questionId" = qu."id"
   WHERE a."id" = NEW."attemptId" AND ao."id" = NEW."answerOptionId";

  IF question_id IS NULL THEN
    RAISE EXCEPTION 'The marked option does not belong to the quiz of this activity';
  END IF;

  IF question_type IN ('SINGLE_CHOICE', 'TRUE_FALSE') AND EXISTS (
       SELECT 1 FROM "AttemptAnswer" aa
         JOIN "AnswerOption" ao ON ao."id" = aa."answerOptionId"
        WHERE aa."attemptId" = NEW."attemptId"
          AND ao."questionId" = question_id
          AND aa."answerOptionId" <> NEW."answerOptionId") THEN
    RAISE EXCEPTION 'This question only accepts one option';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER attempt_answer_valid
  BEFORE INSERT OR UPDATE OR DELETE ON "AttemptAnswer"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_answer();


-- 4.5 Who can take part.
--     a) An attempt can only start while its activity is OPEN.
--     b) In a classroom activity, only students of that classroom can take part.
CREATE OR REPLACE FUNCTION wonder_check_attempt_allowed() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE activity_status text; activity_classroom uuid;
BEGIN
  SELECT "status"::text, "classroomId" INTO activity_status, activity_classroom
    FROM "Activity" WHERE "id" = NEW."activityId";

  IF activity_status <> 'OPEN' THEN
    RAISE EXCEPTION 'The activity is not open';
  END IF;
  IF activity_classroom IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM "ClassroomMember"
        WHERE "classroomId" = activity_classroom
          AND "userId" = NEW."studentId"
          AND "role" = 'STUDENT') THEN
    RAISE EXCEPTION 'Only students of the classroom can take part in this activity';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER attempt_allowed
  BEFORE INSERT ON "Attempt"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_attempt_allowed();

--     c) Grades can only be given to students of the column's classroom.
CREATE OR REPLACE FUNCTION wonder_check_grade_student() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM "GradeItem" gi
         JOIN "ClassroomMember" cm ON cm."classroomId" = gi."classroomId"
        WHERE gi."id" = NEW."gradeItemId"
          AND cm."userId" = NEW."studentId"
          AND cm."role" = 'STUDENT') THEN
    RAISE EXCEPTION 'Grades can only be given to students of the classroom';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER grade_student_in_classroom
  BEFORE INSERT OR UPDATE OF "studentId", "gradeItemId" ON "Grade"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_grade_student();


-- 4.6 Grade columns consistent with their class.
--     The category and activity of a column belong to the same class.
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

CREATE TRIGGER grade_item_same_classroom
  BEFORE INSERT OR UPDATE OF "classroomId", "gradeCategoryId", "activityId" ON "GradeItem"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_grade_item_classroom();


-- 4.7 One equipped item per slot, and boosters cannot be equipped.
CREATE OR REPLACE FUNCTION wonder_check_equipped() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE item_slot text; item_category text;
BEGIN
  IF NEW."isEquipped" THEN
    -- Locks the user row, so two simultaneous equips by the same user are
    -- checked one after the other and cannot both succeed.
    PERFORM 1 FROM "User" WHERE "id" = NEW."userId" FOR UPDATE;
    SELECT "slot", "category"::text INTO item_slot, item_category
      FROM "ShopItem" WHERE "id" = NEW."shopItemId";
    IF item_category = 'BOOSTER' THEN
      RAISE EXCEPTION 'Boosters cannot be equipped';
    END IF;
    IF EXISTS (
      SELECT 1 FROM "Inventory" i JOIN "ShopItem" s ON s."id" = i."shopItemId"
       WHERE i."userId" = NEW."userId" AND i."isEquipped"
         AND s."slot" = item_slot AND i."shopItemId" <> NEW."shopItemId") THEN
      RAISE EXCEPTION 'There is already another equipped item in the slot %', item_slot;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER inventory_equipped_valid
  BEFORE INSERT OR UPDATE OF "isEquipped" ON "Inventory"
  FOR EACH ROW EXECUTE FUNCTION wonder_check_equipped();
