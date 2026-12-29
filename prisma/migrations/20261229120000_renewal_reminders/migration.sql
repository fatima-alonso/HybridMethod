-- Fase 16 (DECISIONS A51): recordatorios de renovación y baja. Solo agrega: la versión anterior de la app
-- sigue funcionando con estos cambios.

-- CreateEnum
CREATE TYPE "RenewalReminderKind" AS ENUM ('before_end', 'after_3_days', 'after_7_days');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "renewalOptOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "service_periods" ADD COLUMN     "remindRenewal" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "renewal_reminders" (
    "id" UUID NOT NULL,
    "servicePeriodId" UUID NOT NULL,
    "kind" "RenewalReminderKind" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renewal_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "renewal_reminders_tokenHash_key" ON "renewal_reminders"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "renewal_reminders_servicePeriodId_kind_key" ON "renewal_reminders"("servicePeriodId", "kind");

-- AddForeignKey
ALTER TABLE "renewal_reminders" ADD CONSTRAINT "renewal_reminders_servicePeriodId_fkey" FOREIGN KEY ("servicePeriodId") REFERENCES "service_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Los meses que ya terminaron al publicar no llevan recordatorios: a quien ya estaba inactivo no le llega
-- nada. Las fechas se guardan en UTC sin zona, así que se comparan con la hora en UTC.
UPDATE "service_periods" SET "remindRenewal" = false WHERE "endDate" <= (now() AT TIME ZONE 'UTC');
