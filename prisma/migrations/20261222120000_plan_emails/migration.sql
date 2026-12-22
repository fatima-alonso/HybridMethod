-- Fase 11 (DECISIONS A45): intentos de enviar el plan en PDF por correo. Solo agrega una tabla: la
-- versión anterior de la app sigue funcionando con ella. No guarda el PDF ni el mensaje.

-- CreateTable
CREATE TABLE "plan_emails" (
    "id" UUID NOT NULL,
    "planBlockId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "plan_emails_planBlockId_createdAt_idx" ON "plan_emails"("planBlockId", "createdAt");

-- AddForeignKey
ALTER TABLE "plan_emails" ADD CONSTRAINT "plan_emails_planBlockId_fkey" FOREIGN KEY ("planBlockId") REFERENCES "plan_blocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Un intento salió o falló, no las dos cosas; sin ninguna fecha, no se supo el resultado.
ALTER TABLE "plan_emails" ADD CONSTRAINT "plan_emails_result_check"
  CHECK ("sentAt" IS NULL OR "failedAt" IS NULL);
