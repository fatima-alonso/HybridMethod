"use client";

import { useId, useState } from "react";

import { inputClass } from "@/components/transfer/styles";
import { PANEL_API_MESSAGES, PLAN_EMAIL } from "@/content/panel";
import { approvalPinSchema } from "@/lib/validations";
import { MAX_PLAN_FILE_BYTES, PLAN_MESSAGE_MAX_LENGTH } from "@/utils/plan-file";

export type PlanEmailValues = { file: File; message: string; pin: string };

type Errors = { file?: string; message?: string; pin?: string };

const EMPTY = { file: null as File | null, message: "", pin: "" };

/**
 * Estado y validación de lo que se le envía al cliente: PDF, mensaje y PIN (Fase 11, DECISIONS
 * A45). El servidor vuelve a validar todo, también que el archivo sea un PDF por su contenido.
 */
export function usePlanEmailFields() {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Errors>({});

  function set(change: Partial<typeof EMPTY>) {
    setValues((current) => ({ ...current, ...change }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(change) as Array<keyof Errors>) delete next[key];
      return next;
    });
  }

  /** Los valores si son válidos; si no, marca los errores y devuelve `null`. */
  function validate(): PlanEmailValues | null {
    const { file, message } = values;
    const pin = approvalPinSchema.safeParse(values.pin);
    const found: Errors = {};
    if (!file) found.file = PANEL_API_MESSAGES.fileMissing;
    else if (file.size > MAX_PLAN_FILE_BYTES) found.file = PANEL_API_MESSAGES.fileTooLarge;
    if (message.trim().length > PLAN_MESSAGE_MAX_LENGTH) found.message = PLAN_EMAIL.messageTooLong;
    if (!pin.success) found.pin = pin.error.issues[0]?.message;
    setErrors(found);
    if (!file || !pin.success || found.file || found.message) return null;
    return { file, message, pin: pin.data };
  }

  return {
    ...values,
    errors,
    set,
    validate,
    clearPin: () => set({ pin: "" }),
    reset: () => {
      setValues(EMPTY);
      setErrors({});
    },
  };
}

export function PlanEmailFields({
  fields,
  customerEmail,
}: {
  fields: ReturnType<typeof usePlanEmailFields>;
  customerEmail: string;
}) {
  const id = useId();
  const { errors } = fields;
  return (
    <div className="space-y-5">
      <p className="break-words text-bone/85">{PLAN_EMAIL.recipient(customerEmail)}</p>
      <div>
        <label htmlFor={`${id}-file`} className="font-semibold">
          {PLAN_EMAIL.fileLabel}
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => fields.set({ file: event.target.files?.[0] ?? null })}
          aria-invalid={Boolean(errors.file)}
          aria-describedby={`${id}-file-hint ${id}-file-error`}
          className={`${inputClass} file:mr-4 file:cursor-pointer file:border-0 file:bg-bone file:px-4 file:py-2 file:font-semibold file:text-ink`}
        />
        <p id={`${id}-file-hint`} className="mt-2 text-sm text-bone/70">
          {PLAN_EMAIL.fileHint}
        </p>
        <FieldError id={`${id}-file-error`} message={errors.file} />
      </div>
      <div>
        <label htmlFor={`${id}-message`} className="font-semibold">
          {PLAN_EMAIL.messageLabel}
        </label>
        <textarea
          id={`${id}-message`}
          rows={4}
          value={fields.message}
          onChange={(event) => fields.set({ message: event.target.value })}
          aria-invalid={Boolean(errors.message)}
          aria-describedby={`${id}-message-error`}
          className={inputClass}
        />
        <FieldError id={`${id}-message-error`} message={errors.message} />
      </div>
      <div>
        <label htmlFor={`${id}-pin`} className="font-semibold">
          {PLAN_EMAIL.pinLabel}
        </label>
        <input
          id={`${id}-pin`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={12}
          value={fields.pin}
          onChange={(event) => fields.set({ pin: event.target.value })}
          aria-invalid={Boolean(errors.pin)}
          aria-describedby={`${id}-pin-hint ${id}-pin-error`}
          className={`${inputClass} max-w-60 font-mono tracking-[0.3em]`}
        />
        <p id={`${id}-pin-hint`} className="mt-2 text-sm text-bone/70">
          {PLAN_EMAIL.pinHint}
        </p>
        <FieldError id={`${id}-pin-error`} message={errors.pin} />
      </div>
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} role="alert" className="mt-2 min-h-5 text-sm font-semibold text-volt">
      {message ?? ""}
    </p>
  );
}
