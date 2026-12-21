import { addDays, businessDaysBetween, type DateString } from "@/utils/business-calendar";

/**
 * Bloques de plan (Fase 10, DECISIONS A44): qué días cubre cada uno y cuándo toca el siguiente.
 * Lógica pura, sin BD: la usan los servicios y la vista previa del formulario en el navegador.
 */

export const MIN_PLAN_WEEKS = 1;
export const MAX_PLAN_WEEKS = 12;
/** Duraciones que se ofrecen con un clic; cualquier otra se escribe en "Otra". */
export const COMMON_PLAN_WEEKS = [3, 4, 5, 6] as const;
/** Días hábiles antes del fin del bloque en que el cliente pasa a "Pendientes de plan". */
export const PLAN_NOTICE_BUSINESS_DAYS = 3;

export function isValidPlanWeeks(weeks: number): boolean {
  return Number.isInteger(weeks) && weeks >= MIN_PLAN_WEEKS && weeks <= MAX_PLAN_WEEKS;
}

export type PlanBlockDates = {
  startsOn: DateString;
  /** Último día del bloque, inclusive. */
  endsOn: DateString;
  /** Día en que el cliente vuelve a "Pendientes de plan". */
  noticeOn: DateString;
};

/**
 * Días que cubre un bloque. Empieza el día de la entrega; si el bloque anterior todavía no termina
 * ese día (entrega adelantada), empieza al día siguiente de que termine.
 */
export function planBlockDates(
  deliveredOn: DateString,
  weeks: number,
  previousEndsOn: DateString | null,
): PlanBlockDates {
  const startsOn =
    previousEndsOn && previousEndsOn >= deliveredOn ? addDays(previousEndsOn, 1) : deliveredOn;
  const endsOn = addDays(startsOn, weeks * 7 - 1);
  return { startsOn, endsOn, noticeOn: planNoticeDate(endsOn) };
}

/** Primer día en que faltan `PLAN_NOTICE_BUSINESS_DAYS` días hábiles o menos para `endsOn`. */
export function planNoticeDate(endsOn: DateString): DateString {
  let day = endsOn;
  while (businessDaysBetween(addDays(day, -1), endsOn) <= PLAN_NOTICE_BUSINESS_DAYS) {
    day = addDays(day, -1);
  }
  return day;
}

/** Cómo va el plan de un cliente según su bloque más reciente. */
export type PlanStatus =
  /** Nunca se le registró un plan. */
  | { kind: "none"; daysWaiting: number }
  /** Su último bloque ya terminó. */
  | { kind: "ended"; endsOn: DateString; daysWaiting: number }
  /** Su último bloque termina en `PLAN_NOTICE_BUSINESS_DAYS` días hábiles o menos. */
  | { kind: "ending"; endsOn: DateString; daysLeft: number }
  /** Entrega anterior a la Fase 10: falta que Ferro complete la duración. */
  | { kind: "no_duration"; deliveredOn: DateString }
  | { kind: "covered"; endsOn: DateString };

/**
 * `coveredSince`: día en que empezó la racha de meses pagados sin interrupción. Un cliente que
 * regresa espera su plan desde que volvió a pagar, no desde que terminó su bloque viejo.
 */
export function planStatus(
  latest: { deliveredOn: DateString; endsOn: DateString | null } | null,
  coveredSince: DateString,
  today: DateString,
): PlanStatus {
  if (!latest) return { kind: "none", daysWaiting: businessDaysBetween(coveredSince, today) };
  const { deliveredOn, endsOn } = latest;
  if (!endsOn) return { kind: "no_duration", deliveredOn };
  if (endsOn < today) {
    const since = endsOn > coveredSince ? endsOn : coveredSince;
    return { kind: "ended", endsOn, daysWaiting: businessDaysBetween(since, today) };
  }
  const daysLeft = businessDaysBetween(today, endsOn);
  return daysLeft <= PLAN_NOTICE_BUSINESS_DAYS
    ? { kind: "ending", endsOn, daysLeft }
    : { kind: "covered", endsOn };
}

/** ¿Ferro tiene algo que hacer con su plan? (Solo cuenta si el cliente está activo.) */
export function needsPlan(status: PlanStatus): boolean {
  return status.kind !== "covered";
}

/**
 * Orden de "Pendientes de plan" (mayor = primero): los que ya no tienen plan, por días esperando;
 * después los que están por terminar, el más próximo primero; al final, los que solo necesitan
 * que se complete la duración.
 */
export function planUrgency(status: PlanStatus): number {
  switch (status.kind) {
    case "none":
    case "ended":
      return status.daysWaiting;
    case "ending":
      return -1 - status.daysLeft;
    case "no_duration":
      return -2 - PLAN_NOTICE_BUSINESS_DAYS;
    case "covered":
      return -3 - PLAN_NOTICE_BUSINESS_DAYS;
  }
}
