import { getPrisma } from "@/lib/prisma";
import { businessDate, dateStringToDbDate } from "@/utils/business-calendar";
import { addBusinessMonths } from "@/utils/service-period";

import { recordAudit } from "./audit.service";
import { LIVE_BLOCKS } from "./delivery.service";
import { EmailDeliveryError, sendTestsRequestEmail } from "./email.service";
import { createTestsInvitation, isWaitingForTests } from "./initial-tests.service";

/**
 * Tareas diarias de las pruebas iniciales (Fase 13, DECISIONS B21 c y g, A48, SDD §7.8): el único
 * recordatorio al cliente y el borrado de los resultados. Idempotentes.
 */

/** Los resultados se borran a los 12 meses del fin del último mes pagado (B21 g). */
export const TEST_RESULTS_RETENTION_MONTHS = 12;

/**
 * Recuerda sus pruebas, una sola vez, a quien pagó hace 2 días naturales o más, no las ha enviado y
 * sigue con un mes pagado. Devuelve cuántos correos salieron. Si Resend rechaza uno, se intenta de
 * nuevo al día siguiente; cualquier otro fallo no se repite, para no arriesgar un segundo correo.
 */
export async function sendTestsReminders(
  db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const pending = {
    reminderSentAt: null,
    submittedAt: null,
    cancelledAt: null,
    reminderDueOn: { lte: dateStringToDbDate(businessDate(now)) },
  };
  const due = await db.initialTest.findMany({
    where: {
      ...pending,
      customer: { contracts: { some: { servicePeriods: { some: { endDate: { gt: now } } } } } },
    },
    include: { program: true, customer: { include: { planBlocks: LIVE_BLOCKS } } },
    orderBy: { createdAt: "asc" },
  });
  let sent = 0;
  for (const test of due) {
    const { customer, program } = test;
    // Ferro ya le entregó su plan, o le pidió unas más recientes (p. ej. cambió de programa).
    if (!isWaitingForTests(test, customer.planBlocks)) continue;
    const newer = await db.initialTest.count({
      where: { customerId: customer.id, createdAt: { gt: test.createdAt } },
    });
    if (newer > 0) continue;
    // Se marca antes de enviar: dos ejecuciones a la vez no mandan dos correos.
    const { count } = await db.initialTest.updateMany({
      where: { id: test.id, ...pending },
      data: { reminderSentAt: now },
    });
    if (count === 0) continue;
    try {
      await sendTestsRequestEmail({
        kind: "reminder",
        to: customer.email,
        customerName: customer.fullName,
        programName: program.name,
        tests: await createTestsInvitation(test.id, program, "reminder", db, now),
      });
      sent += 1;
    } catch (error) {
      const reason = error instanceof Error ? error.name : "error desconocido";
      console.error(`[initial-tests] No salió el recordatorio de las pruebas ${test.id}:`, reason);
      if (error instanceof EmailDeliveryError) {
        await db.initialTest.update({ where: { id: test.id }, data: { reminderSentAt: null } });
      }
      await recordAudit(
        {
          action: "tests.reminder_failed",
          actor: "system",
          entityType: "InitialTest",
          entityId: test.id,
          metadata: { reason },
        },
        db,
      ).catch(() => undefined);
    }
  }
  return sent;
}

/**
 * Borra las pruebas (resultados, comentario y enlaces) de quien terminó su último mes pagado hace 12
 * meses o más. En la bitácora queda cuántas se borraron, sin ningún valor.
 */
export async function purgeOldTestResults(
  db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const cutoff = addBusinessMonths(now, -TEST_RESULTS_RETENTION_MONTHS);
  const where = {
    createdAt: { lte: cutoff },
    customer: { contracts: { none: { servicePeriods: { some: { endDate: { gt: cutoff } } } } } },
  };
  return db.$transaction(async (tx) => {
    const old = await tx.initialTest.groupBy({ by: ["customerId"], where, _count: true });
    if (old.length === 0) return 0;
    const { count } = await tx.initialTest.deleteMany({ where });
    for (const { customerId, _count } of old) {
      await recordAudit(
        {
          action: "tests.purged",
          actor: "system",
          entityType: "Customer",
          entityId: customerId,
          metadata: { tests: _count },
        },
        tx,
      );
    }
    return count;
  });
}
