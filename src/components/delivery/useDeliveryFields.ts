import { useState } from "react";

import { DELIVERY_FIELDS, formatDateString } from "@/content/plan-delivery";
import { isValidDateString, type DateString } from "@/utils/business-calendar";
import {
  COMMON_PLAN_WEEKS,
  isValidPlanWeeks,
  MAX_PLAN_WEEKS,
  MIN_PLAN_WEEKS,
} from "@/utils/plan-block";

export type DeliveryRange = { minDate: string; maxDate: string };
export type DeliveryValues = { deliveredOn: DateString; weeks: number };
export type WeeksChoice = number | "other" | null;

function initialChoice(weeks: number | null): WeeksChoice {
  if (weeks === null) return null;
  return (COMMON_PLAN_WEEKS as readonly number[]).includes(weeks) ? weeks : "other";
}

/**
 * Estado y validación de una entrega: fecha y duración (Fase 10, DECISIONS A44). El servidor
 * vuelve a validar todo; aquí es para avisar antes de enviar.
 */
export function useDeliveryFields(
  range: DeliveryRange,
  initial: { deliveredOn: string; weeks: number | null },
) {
  const [date, setDateValue] = useState(initial.deliveredOn);
  const [choice, setChoiceValue] = useState<WeeksChoice>(initialChoice(initial.weeks));
  const [other, setOtherValue] = useState(
    initialChoice(initial.weeks) === "other" ? String(initial.weeks) : "",
  );
  const [dateError, setDateError] = useState<string | null>(null);
  const [weeksError, setWeeksError] = useState<string | null>(null);

  const typed = /^\d+$/.test(other.trim()) ? Number(other.trim()) : NaN;
  const candidate = choice === "other" ? typed : choice;
  const weeks = candidate !== null && isValidPlanWeeks(candidate) ? candidate : null;
  const deliveredOn =
    isValidDateString(date) && date >= range.minDate && date <= range.maxDate ? date : null;

  /** Los valores si son válidos; si no, marca los errores y devuelve `null`. */
  function validate(): DeliveryValues | null {
    setDateError(
      deliveredOn
        ? null
        : isValidDateString(date)
          ? DELIVERY_FIELDS.dateOutOfRange(
              formatDateString(range.minDate),
              formatDateString(range.maxDate),
            )
          : DELIVERY_FIELDS.dateRequired,
    );
    setWeeksError(
      weeks !== null
        ? null
        : choice === "other"
          ? DELIVERY_FIELDS.weeksInvalid(MIN_PLAN_WEEKS, MAX_PLAN_WEEKS)
          : DELIVERY_FIELDS.weeksRequired,
    );
    return deliveredOn && weeks !== null ? { deliveredOn, weeks } : null;
  }

  return {
    range,
    date,
    choice,
    other,
    dateError,
    weeksError,
    /** Valores válidos hasta ahora, para la vista previa. */
    values: deliveredOn && weeks !== null ? { deliveredOn, weeks } : null,
    setDate(value: string) {
      setDateValue(value);
      setDateError(null);
    },
    setChoice(value: WeeksChoice) {
      setChoiceValue(value);
      setWeeksError(null);
    },
    setOther(value: string) {
      setOtherValue(value);
      setWeeksError(null);
    },
    validate,
  };
}

export type DeliveryFieldsState = ReturnType<typeof useDeliveryFields>;
