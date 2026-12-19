-- Fase 9 (DECISIONS A43): inicio de sesión del panel de Ferro.
-- Códigos de un solo uso con propósito y sesiones genéricas (solo el hash del token).

-- CreateEnum
CREATE TYPE "OneTimeCodePurpose" AS ENUM ('customer_verification', 'panel_login');

-- DropIndex
DROP INDEX "otp_verifications_email_createdAt_idx";

-- AlterTable
ALTER TABLE "otp_verifications" ADD COLUMN     "purpose" "OneTimeCodePurpose" NOT NULL DEFAULT 'customer_verification';

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_tokenHash_key" ON "auth_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "auth_sessions_subject_expiresAt_idx" ON "auth_sessions"("subject", "expiresAt");

-- CreateIndex
CREATE INDEX "otp_verifications_purpose_email_createdAt_idx" ON "otp_verifications"("purpose", "email", "createdAt");

-- Restricciones que Prisma no expresa: una sesión vence después de crearse y el user-agent tiene
-- un tope (viene del cliente).
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_expires_after_created_check"
  CHECK ("expiresAt" > "createdAt");
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_agent_length_check"
  CHECK ("userAgent" IS NULL OR char_length("userAgent") <= 512);
