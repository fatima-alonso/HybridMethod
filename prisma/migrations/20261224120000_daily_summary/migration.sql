-- Fase 14 (DECISIONS A49): un registro por día del resumen que recibe Ferro, y se retira el botón de
-- entrega de los correos anteriores a A46. Los enlaces borrados solo guardaban un hash y su vencimiento:
-- las entregas viven en "plan_blocks". Publicar cuando ya vencieron los últimos (docs/LANZAMIENTO.md).

-- CreateTable
CREATE TABLE "daily_summaries" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "needPlan" INTEGER NOT NULL,
    "waitingTests" INTEGER NOT NULL,
    "pendingTransfers" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_summaries_date_key" ON "daily_summaries"("date");

-- DropForeignKey
ALTER TABLE "plan_delivery_links" DROP CONSTRAINT "plan_delivery_links_servicePeriodId_fkey";

-- DropTable
DROP TABLE "plan_delivery_links";
