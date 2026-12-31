-- CreateTable
CREATE TABLE "PrimaryAdministrator" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "userId" UUID NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrimaryAdministrator_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrimaryAdministrator_userId_role_key" ON "PrimaryAdministrator"("userId", "role");

-- AddForeignKey
ALTER TABLE "PrimaryAdministrator" ADD CONSTRAINT "PrimaryAdministrator_userId_role_fkey" FOREIGN KEY ("userId", "role") REFERENCES "UserRole"("userId", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Primary administrator integrity
ALTER TABLE "PrimaryAdministrator"
  ADD CONSTRAINT primary_administrator_singleton CHECK ("id" = 1),
  ADD CONSTRAINT primary_administrator_role_valid CHECK ("role" = 'ADMIN');

-- Prevent modification or deletion of the primary administrator designation
CREATE TRIGGER primary_administrator_append_only
  BEFORE UPDATE OR DELETE ON "PrimaryAdministrator"
  FOR EACH ROW EXECUTE FUNCTION wonder_forbid_mutation();