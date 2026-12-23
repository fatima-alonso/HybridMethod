"use client";

import { useId } from "react";

import { inputClass } from "@/components/transfer/styles";
import { DELIVERY_FIELDS, formatDateString } from "@/content/plan-delivery";
import type { DateString } from "@/utils/business-calendar";
import {
  COMMON_PLAN_WEEKS,
  MAX_PLAN_WEEKS,
  MIN_PLAN_WEEKS,
  planBlockDates,
  planNoticeDate,
} from "@/utils/plan-block";

import type { DeliveryFieldsState } from "./useDeliveryFields";

type Props = {
  fields: DeliveryFieldsState;
  /** Fin del bloque anterior, o `null`. */
  previousEndsOn: DateString | null;
  /** Días hábiles antes del fin del plan en que vuelve a "Pendientes de plan". */
  noticeDays: number;
};

/**
 * Fecha de entrega, duración (3, 4, 5, 6 u "Otra") y los días que cubriría el plan, calculados al
 * momento (Fase 10, DECISIONS A44).
 */
export function DeliveryFields({ fields, previousEndsOn, noticeDays }: Props) {
  const id = useId();
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={`${id}-date`} className="font-semibold">
          {DELIVERY_FIELDS.dateLabel}
        </label>
        <input
          id={`${id}-date`}
          name="deliveredOn"
          type="date"
          value={fields.date}
          min={fields.range.minDate}
          max={fields.range.maxDate}
          onChange={(event) => fields.setDate(event.target.value)}
          aria-invalid={Boolean(fields.dateError)}
          aria-describedby={`${id}-date-hint ${id}-date-error`}
          className={`${inputClass} max-w-64 [color-scheme:dark]`}
        />
        <p id={`${id}-date-hint`} className="mt-2 text-sm text-bone/70">
          {DELIVERY_FIELDS.dateHint}
        </p>
        <FieldError id={`${id}-date-error`} message={fields.dateError} />
      </div>

      <fieldset aria-describedby={`${id}-weeks-error`}>
        <legend className="font-semibold">{DELIVERY_FIELDS.weeksLabel}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[...COMMON_PLAN_WEEKS, "other" as const].map((option) => (
            <label
              key={option}
              className="cursor-pointer border-2 border-bone/25 px-4 py-3 font-semibold hover:border-bone has-checked:border-volt has-checked:bg-volt has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-volt"
            >
              <input
                type="radio"
                name={`${id}-weeks`}
                value={option}
                checked={fields.choice === option}
                onChange={() => fields.setChoice(option)}
                className="sr-only"
              />
              {option === "other"
                ? DELIVERY_FIELDS.weeksOther
                : DELIVERY_FIELDS.weeksOption(option)}
            </label>
          ))}
        </div>
        {fields.choice === "other" ? (
          <div className="mt-4">
            <label htmlFor={`${id}-other`}>{DELIVERY_FIELDS.weeksOtherLabel}</label>
            <input
              id={`${id}-other`}
              type="number"
              inputMode="numeric"
              min={MIN_PLAN_WEEKS}
              max={MAX_PLAN_WEEKS}
              step={1}
              value={fields.other}
              onChange={(event) => fields.setOther(event.target.value)}
              aria-invalid={Boolean(fields.weeksError)}
              aria-describedby={`${id}-weeks-error`}
              className={`${inputClass} max-w-32`}
            />
          </div>
        ) : null}
        <FieldError id={`${id}-weeks-error`} message={fields.weeksError} />
      </fieldset>

      <div aria-live="polite">
        {fields.values ? (
          <DeliveryPreview
            {...planBlockDates(fields.values.deliveredOn, fields.values.weeks, previousEndsOn)}
            noticeDays={noticeDays}
            afterPrevious={Boolean(previousEndsOn && previousEndsOn >= fields.values.deliveredOn)}
          />
        ) : null}
      </div>
    </div>
  );
}

function FieldError({ id, message }: { id: string; message: string | null }) {
  return (
    <p id={id} role="alert" className="mt-2 min-h-5 text-sm font-semibold text-volt">
      {message ?? ""}
    </p>
  );
}

function DeliveryPreview({
  startsOn,
  endsOn,
  noticeDays,
  afterPrevious,
}: {
  startsOn: DateString;
  endsOn: DateString;
  noticeDays: number;
  afterPrevious: boolean;
}) {
  return (
    <div className="space-y-1 border-l-4 border-volt pl-4">
      <p className="font-semibold">
        {DELIVERY_FIELDS.preview(formatDateString(startsOn), formatDateString(endsOn))}
      </p>
      {afterPrevious ? (
        <p className="text-sm text-bone/75">{DELIVERY_FIELDS.previewAfterPrevious}</p>
      ) : null}
      <p className="text-sm text-bone/75">
        {DELIVERY_FIELDS.previewNotice(formatDateString(planNoticeDate(endsOn, noticeDays)))}
      </p>
    </div>
  );
}
