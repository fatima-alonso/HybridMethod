import type { RenewalReminderKind } from "@/generated/prisma/client";
import { addDays, type DateString } from "@/utils/business-calendar";

/**
 * Calendario de los recordatorios de renovación (Fase 16, DECISIONS A51): 3 días antes del día en que
 * termina el mes pagado, y 3 y 7 días después.
 */

const OFFSETS: ReadonlyArray<{ kind: RenewalReminderKind; days: number }> = [
  { kind: "before_end", days: -3 },
  { kind: "after_3_days", days: 3 },
  { kind: "after_7_days", days: 7 },
];

/**
 * Si el cron no corrió o Resend rechazó el correo, puede salir hasta 2 días tarde. Después ya no: así
 * dos recordatorios nunca caen el mismo día y ninguno llega con una fecha que ya no aplica.
 */
export const RENEWAL_REMINDER_GRACE_DAYS = 2;

export type RenewalReminderDate = {
  kind: RenewalReminderKind;
  /** Día en que toca. */
  dueOn: DateString;
  /** Último día en que todavía puede salir. */
  lastDay: DateString;
};

/** Los tres recordatorios de un mes que termina el día `endsOn`, en orden. */
export function renewalReminderDates(endsOn: DateString): RenewalReminderDate[] {
  return OFFSETS.map(({ kind, days }) => ({
    kind,
    dueOn: addDays(endsOn, days),
    lastDay: addDays(endsOn, days + RENEWAL_REMINDER_GRACE_DAYS),
  }));
}

/** El recordatorio que puede salir hoy, o `null`. Nunca hay más de uno. */
export function renewalReminderFor(
  endsOn: DateString,
  today: DateString,
): RenewalReminderKind | null {
  return (
    renewalReminderDates(endsOn).find(({ dueOn, lastDay }) => dueOn <= today && today <= lastDay)
      ?.kind ?? null
  );
}
