-- Fase 12 (DECISIONS A47): pruebas iniciales del cliente y sus enlaces. Solo agrega tablas: la versión
-- anterior de la app sigue funcionando con ellas.

-- CreateEnum
CREATE TYPE "InitialTestStatus" AS ENUM ('draft', 'submitted');

-- CreateTable
CREATE TABLE "initial_tests" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "programId" UUID NOT NULL,
    "status" "InitialTestStatus" NOT NULL DEFAULT 'draft',
    "results" JSONB NOT NULL DEFAULT '{}',
    "comment" TEXT,
    "submittedAt" TIMESTAMP(3),
    "correctedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "initial_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "initial_test_links" (
    "id" UUID NOT NULL,
    "initialTestId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "initial_test_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "initial_tests_customerId_createdAt_idx" ON "initial_tests"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "initial_tests_programId_idx" ON "initial_tests"("programId");

-- CreateIndex
CREATE UNIQUE INDEX "initial_test_links_tokenHash_key" ON "initial_test_links"("tokenHash");

-- CreateIndex
CREATE INDEX "initial_test_links_initialTestId_idx" ON "initial_test_links"("initialTestId");

-- AddForeignKey
ALTER TABLE "initial_tests" ADD CONSTRAINT "initial_tests_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "initial_tests" ADD CONSTRAINT "initial_tests_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "initial_test_links" ADD CONSTRAINT "initial_test_links_initialTestId_fkey" FOREIGN KEY ("initialTestId") REFERENCES "initial_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Enviadas si y solo si tienen fecha de envío; solo se corrige lo que ya se envió.
ALTER TABLE "initial_tests" ADD CONSTRAINT "initial_tests_submitted_check"
  CHECK (("status" = 'submitted') = ("submittedAt" IS NOT NULL));
ALTER TABLE "initial_tests" ADD CONSTRAINT "initial_tests_corrected_check"
  CHECK ("correctedAt" IS NULL OR "submittedAt" IS NOT NULL);
