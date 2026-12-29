-- Fase 13 (DECISIONS A48): recordatorio y cancelación de las pruebas iniciales. Solo agrega columnas que
-- aceptan nulos: la versión anterior de la app sigue funcionando con ellas.

-- AlterTable
ALTER TABLE "initial_tests" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "reminderDueOn" DATE,
ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "initial_tests_reminderDueOn_idx" ON "initial_tests"("reminderDueOn");
