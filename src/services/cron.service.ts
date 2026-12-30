import { getPrisma } from "@/lib/prisma";
import { purgeRateLimitBuckets } from "@/lib/rate-limit";
import { businessDate, dateStringToDbDate, type DateString } from "@/utils/business-calendar";

import {
  activateDueScheduledContracts,
  completeExpiredContracts,
  expireStalePendingContracts,
} from "./contract.service";
import { sendDailySummary } from "./daily-summary.service";
import { purgeOldTestResults, sendTestsReminders } from "./initial-tests-jobs.service";
import { sendRenewalReminders } from "./renewal-reminder.service";
import { purgeOldSessions } from "./session.service";
import { purgeOldVerificationCodes } from "./verification.service";
import { advanceWaitlistQuietly } from "./waitlist.service";

/**
 * Tareas diarias (SDD §7.8). Las ejecuta `GET /api/cron/daily` (Vercel Cron, una vez al día).
 * Todas son idempotentes: ejecutarlas dos veces el mismo día no duplica nada.
 *
 * Desde la Fase 9 (DECISIONS A43) ya no envía el recordatorio por cliente de "pendiente de plan":
 * los pendientes se ven en el panel. Desde la Fase 14 (A49), de lunes a viernes sin festivos, le
 * manda a Ferro un resumen corto si hay algo pendiente.
 */

export type DailyJobsResult = {
  expiredPending: number;
  scheduledActivated: number;
  completed: number;
  rateLimitBucketsPurged: number;
  /** Códigos de un solo uso vencidos hace más de un día que se borraron (A36). */
  otpCodesPurged: number;
  /** Sesiones del panel vencidas o cerradas hace más de 30 días que se borraron (A43). */
  sessionsPurged: number;
  /** Pruebas iniciales borradas a los 12 meses del último mes pagado (A48). */
  testsPurged: number;
  /** Lugares libres que se le ofrecieron a la lista de espera (Fase 17, A53). */
  placesOffered: number;
  /** Recordatorios de pruebas iniciales que salieron (A48). */
  testsReminded: number;
  /** Recordatorios de renovación que salieron (Fase 16, A51). */
  renewalsReminded: number;
  /** `true` si salió el resumen del día para Ferro (Fase 14, A49). */
  summarySent: boolean;
};

export async function runDailyJobs(
  db = getPrisma(),
  now: Date = new Date(),
): Promise<DailyJobsResult> {
  const expiredPending = await expireStalePendingContracts(db, now);
  // Primero los meses que empiezan y después los que terminan (un mes puede hacer las dos cosas).
  const scheduledActivated = await activateDueScheduledContracts(db, now);
  const completed = await completeExpiredContracts(db, now);
  const rateLimitBucketsPurged = await purgeRateLimitBuckets(undefined, db, now);
  const otpCodesPurged = await purgeOldVerificationCodes(db, now);
  const sessionsPurged = await purgeOldSessions(db, now);
  const testsPurged = await purgeOldTestResults(db, now);
  // Al final: los correos son lo único que depende de un servicio externo. El resumen ya cuenta los cambios de hoy.
  const placesOffered = await advanceWaitlistQuietly(db, now);
  const testsReminded = await sendTestsReminders(db, now);
  const renewalsReminded = await sendRenewalReminders(db, now);
  const summarySent = await sendDailySummary(db, now);
  return {
    expiredPending,
    scheduledActivated,
    completed,
    rateLimitBucketsPurged,
    otpCodesPurged,
    sessionsPurged,
    testsPurged,
    placesOffered,
    testsReminded,
    renewalsReminded,
    summarySent,
  };
}

/** Instante en que empieza un día del negocio (00:00 en America/Mexico_City). */
export function startOfBusinessDay(day: DateString): Date {
  // El desfase de la zona está entre −14 y +14 horas: la primera hora de ese rango que ya cae en
  // `day` es su medianoche local (México usa desfases de horas completas).
  const base = dateStringToDbDate(day).getTime();
  for (let hours = -14; hours <= 14; hours += 1) {
    const instant = new Date(base + hours * 3600_000);
    if (businessDate(instant) === day) return instant;
  }
  return new Date(base);
}
