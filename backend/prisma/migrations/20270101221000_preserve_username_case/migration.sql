BEGIN;

-- Enables case-insensitive text comparisons
CREATE EXTENSION IF NOT EXISTS citext;

-- Preserves username casing while enforcing case-insensitive comparisons
ALTER TABLE "User"
  ALTER COLUMN "username" TYPE citext
  USING "username"::citext;

COMMIT;