-- Fase 17 (DECISIONS A53): cupo y lista de espera. Solo agrega: la versión anterior de la app sigue
-- funcionando con estos cambios.

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('waiting', 'offered', 'joined', 'expired', 'left');

-- CreateEnum
CREATE TYPE "PlaceKind" AS ENUM ('client', 'friend');

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "placeReservedUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "endedByFailedPayment" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "place_quota" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "clients" INTEGER NOT NULL DEFAULT 10,
    "friends" INTEGER NOT NULL DEFAULT 5,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "place_quota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist_entries" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "programId" UUID NOT NULL,
    "paymentType" "PaymentType" NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'waiting',
    "kind" "PlaceKind" NOT NULL DEFAULT 'client',
    "tokenHash" TEXT,
    "offeredAt" TIMESTAMP(3),
    "offerExpiresAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "friend_invitations" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "friend_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_entries_tokenHash_key" ON "waitlist_entries"("tokenHash");

-- CreateIndex
CREATE INDEX "waitlist_entries_status_createdAt_idx" ON "waitlist_entries"("status", "createdAt");

-- CreateIndex
CREATE INDEX "waitlist_entries_customerId_idx" ON "waitlist_entries"("customerId");

-- CreateIndex
CREATE INDEX "waitlist_entries_programId_idx" ON "waitlist_entries"("programId");

-- CreateIndex
CREATE INDEX "friend_invitations_email_idx" ON "friend_invitations"("email");

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Un cliente tiene como máximo una entrada abierta en la lista.
CREATE UNIQUE INDEX "waitlist_entries_open_customer_key" ON "waitlist_entries"("customerId") WHERE "status" IN ('waiting', 'offered');

-- Una sola invitación abierta por correo, normalizado como en customers.
CREATE UNIQUE INDEX "friend_invitations_open_email_key" ON "friend_invitations"("email") WHERE "joinedAt" IS NULL;
ALTER TABLE "friend_invitations" ADD CONSTRAINT "friend_invitations_email_normalized" CHECK ("email" = lower(btrim("email")));

-- El cupo es una sola fila: 10 clientes y 5 amigos.
ALTER TABLE "place_quota" ADD CONSTRAINT "place_quota_single_row" CHECK ("id" = 1);
ALTER TABLE "place_quota" ADD CONSTRAINT "place_quota_not_negative" CHECK ("clients" >= 0 AND "friends" >= 0);
INSERT INTO "place_quota" ("id", "clients", "friends", "updatedAt") VALUES (1, 10, 5, (now() AT TIME ZONE 'UTC'));

-- Suscripciones que ya se habían cancelado por no poder cobrarlas: su lugar también se guarda 7 días.
UPDATE "subscriptions" SET "endedByFailedPayment" = true
WHERE "status" = 'canceled' AND "contractId"::text IN (
  SELECT "entityId" FROM "audit_logs"
  WHERE "action" = 'subscription.cancelled' AND "metadata"->>'reason' = 'payment_attempts_exhausted'
);
