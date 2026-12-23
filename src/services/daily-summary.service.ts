import { getConfig } from "@/lib/config";
import { getPrisma } from "@/lib/prisma";
import { businessDate, dateStringToDbDate, isBusinessDay } from "@/utils/business-calendar";
import { formatBusinessDate } from "@/utils/format";
import { PANEL_CUSTOMERS_PATH, PANEL_TRANSFERS_PATH } from "@/utils/panel-links";

import { recordAudit } from "./audit.service";
import { EmailDeliveryError, sendDailySummaryEmail } from "./email.service";
import { listPanelCustomers } from "./panel-customers.service";
import { countPendingTransfers } from "./panel-transfers.service";

/**
 * Resumen diario para Ferro (Fase 14, RF-28, DECISIONS B20 d, A49, SDD §7.8): cuántos clientes
 * necesitan plan, cuántos no han enviado sus pruebas y cuántas transferencias hay por confirmar.
 * Son las mismas cuentas que muestra el panel.
 */

type Counts = { needPlan: number; waitingTests: number; pendingTransfers: number };

/** Página de lo primero que Ferro puede resolver: planes, transferencias o, si no, las pruebas. */
function panelPath({ needPlan, pendingTransfers }: Counts): string {
  if (needPlan > 0) return PANEL_CUSTOMERS_PATH;
  return pendingTransfers > 0 ? PANEL_TRANSFERS_PATH : `${PANEL_CUSTOMERS_PATH}?filtro=pruebas`;
}

/**
 * Manda el resumen de hoy, solo en días hábiles y solo si hay algo pendiente. Devuelve si salió.
 *
 * La fila del día se crea antes de enviar: dos ejecuciones no mandan dos correos. Si Resend lo
 * rechaza, la fila se borra para poder repetirlo ese día; cualquier otro fallo no se repite, para no
 * arriesgar un segundo correo. Nunca lanza: las demás tareas del cron ya terminaron.
 */
export async function sendDailySummary(db = getPrisma(), now: Date = new Date()): Promise<boolean> {
  const today = businessDate(now);
  if (!isBusinessDay(today)) return false;
  const date = dateStringToDbDate(today);
  let claimed = false;
  try {
    const customers = await listPanelCustomers({}, db, now);
    const counts: Counts = {
      needPlan: customers.counts.pendientes,
      waitingTests: customers.counts.pruebas,
      pendingTransfers: await countPendingTransfers(db, now),
    };
    if (Object.values(counts).every((count) => count === 0)) return false;

    const { count } = await db.dailySummary.createMany({
      data: { ...counts, date, createdAt: now },
      skipDuplicates: true,
    });
    if (count === 0) return false;
    claimed = true;
    await sendDailySummaryEmail({
      ...counts,
      date: formatBusinessDate(now),
      panelUrl: `${getConfig().APP_URL}${panelPath(counts)}`,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "error desconocido";
    console.error(`[daily-summary] No salió el resumen del ${today}:`, reason);
    if (claimed && error instanceof EmailDeliveryError) {
      await db.dailySummary.delete({ where: { date } }).catch(() => undefined);
    }
    await recordAudit(
      {
        action: "summary.failed",
        actor: "system",
        entityType: "DailySummary",
        entityId: today,
        metadata: { reason },
      },
      db,
    ).catch(() => undefined);
    return false;
  }
  await db.dailySummary.update({ where: { date }, data: { sentAt: now } }).catch(() => undefined);
  return true;
}
