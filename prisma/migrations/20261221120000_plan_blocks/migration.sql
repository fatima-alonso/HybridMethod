-- Fase 10 (DECISIONS A44): bloques de plan con duración. Reemplazan a la fecha de entrega que se
-- guardaba en cada mes pagado (`service_periods.planDeliveredOn`).

-- CreateTable
CREATE TABLE "plan_blocks" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "programId" UUID NOT NULL,
    "servicePeriodId" UUID NOT NULL,
    "deliveredOn" DATE NOT NULL,
    "weeks" INTEGER,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correctedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "plan_blocks_customerId_deliveredOn_idx" ON "plan_blocks"("customerId", "deliveredOn");
CREATE INDEX "plan_blocks_programId_idx" ON "plan_blocks"("programId");
CREATE INDEX "plan_blocks_servicePeriodId_idx" ON "plan_blocks"("servicePeriodId");

-- AddForeignKey
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_servicePeriodId_fkey" FOREIGN KEY ("servicePeriodId") REFERENCES "service_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones que Prisma no expresa: de 1 a 12 semanas; el bloque no empieza antes de la entrega,
-- y su fin sale de la duración (los dos nulos solo en las entregas convertidas aquí abajo).
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_weeks_check"
  CHECK ("weeks" IS NULL OR "weeks" BETWEEN 1 AND 12);
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_starts_after_delivery_check"
  CHECK ("startsOn" >= "deliveredOn");
ALTER TABLE "plan_blocks" ADD CONSTRAINT "plan_blocks_ends_on_check"
  CHECK (
    ("weeks" IS NULL AND "endsOn" IS NULL)
    OR ("weeks" IS NOT NULL AND "endsOn" IS NOT NULL AND "endsOn" = "startsOn" + "weeks" * 7 - 1)
  );

-- Entregas ya registradas: cada una pasa a ser un bloque sin duración, que Ferro completa desde la
-- ficha del cliente ("Corregir entrega"). Si no hay ninguna, no inserta nada.
INSERT INTO "plan_blocks"
  ("id", "customerId", "programId", "servicePeriodId", "deliveredOn", "startsOn", "recordedAt", "updatedAt")
SELECT gen_random_uuid(), c."customerId", sp."programId", sp."id", sp."planDeliveredOn",
       sp."planDeliveredOn", COALESCE(sp."deliveryRecordedAt", sp."updatedAt"), CURRENT_TIMESTAMP
FROM "service_periods" sp
JOIN "contracts" c ON c."id" = sp."contractId"
WHERE sp."planDeliveredOn" IS NOT NULL;

-- Se retiran las columnas que reemplaza PlanBlock y la del recordatorio, sin uso desde la Fase 9.
ALTER TABLE "service_periods" DROP CONSTRAINT "service_periods_delivery_after_payment_check";
DROP INDEX "service_periods_planDeliveredOn_paidAt_idx";
ALTER TABLE "service_periods" DROP COLUMN "planDeliveredOn",
DROP COLUMN "deliveryRecordedAt",
DROP COLUMN "lastReminderAt";
