"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import {
  PROGRAM_TESTS,
  TEST_COMMENT_MAX_LENGTH,
  TEST_FIELD_ERRORS,
  TEST_FIELDS,
  TESTS_PAGE,
  type TestFieldKey,
} from "@/content/initial-tests";
import {
  kilosToPounds,
  parseTestInput,
  parseTestTime,
  run5kPace,
  type TestErrors,
  type TestInput,
} from "@/utils/initial-tests";

import type { TestsFormData } from "./InitialTestsFlow";

type FormErrors = TestErrors & { comment?: string };
type Action = "save" | "submit";

type Props = {
  token: string;
  form: TestsFormData;
  onSubmitted: (form: TestsFormData) => void;
  /** Solo al corregir: vuelve a lo que ya se envió. */
  onCancel?: () => void;
};

/** Errores por campo de una respuesta `400 invalid_input` (`results.<campo>` y `comment`). */
function serverErrors(body: Record<string, unknown> | undefined): FormErrors {
  const fields = (body?.fields ?? {}) as Record<string, string>;
  return Object.fromEntries(
    Object.entries(fields).map(([key, message]) => [key.replace(/^results\./, ""), message]),
  );
}

/**
 * Campos del programa, comentario, "Guardar avance" y "Enviar resultados" (o "Enviar corrección").
 * Valida antes de enviar con las mismas reglas del servidor, que vuelve a comprobar todo.
 */
export function TestsForm({ token, form, onSubmitted, onCancel }: Props) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [input, setInput] = useState<TestInput>(form.input);
  const [comment, setComment] = useState(form.comment ?? "");
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const hydrated = useHydrated();

  const keys = PROGRAM_TESTS[form.program];
  const hasLoads = keys.some((key) => TEST_FIELDS[key].kind === "load");
  const firstLoad = keys.find((key) => TEST_FIELDS[key].kind === "load");
  const correcting = Boolean(form.submittedAt);

  function change(key: TestFieldKey, value: string) {
    setInput((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSaved(false);
  }

  function showErrors(next: FormErrors) {
    setErrors(next);
    setError(TESTS_PAGE.fixErrors);
    const first = [...keys, "comment" as const].find((key) => next[key]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  async function send(action: Action) {
    if (busy) return;
    setError(null);
    setSaved(false);
    const next: FormErrors = {
      ...parseTestInput(form.program, input, { complete: action === "submit", range: form.range })
        .errors,
    };
    if (comment.trim().length > TEST_COMMENT_MAX_LENGTH) {
      next.comment = TEST_FIELD_ERRORS.commentTooLong;
    }
    if (Object.keys(next).length > 0) return showErrors(next);
    setErrors({});
    setBusy(action);
    const result = await postJson<{ form: TestsFormData }>(`/api/initial-tests/${action}`, {
      token,
      results: input,
      comment,
    });
    setBusy(null);
    if (result.ok) {
      if (action === "submit") onSubmitted(result.data.form);
      else setSaved(true);
      return;
    }
    const fields = result.error === "invalid_input" ? serverErrors(result.body) : {};
    if (Object.keys(fields).length > 0) return showErrors(fields);
    setError(
      result.status === 0 ? TESTS_PAGE.networkError : result.message || TESTS_PAGE.genericError,
    );
  }

  const seconds = parseTestTime(input.run5kTime ?? "");
  return (
    <form
      ref={formRef}
      method="post"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void send("submit");
      }}
      className="space-y-5"
    >
      {keys.map((key) => {
        const field = TEST_FIELDS[key];
        const isDate = field.kind === "date";
        return (
          <div key={key} className="space-y-5">
            {key === firstLoad && hasLoads ? <KilosConverter /> : null}
            <div>
              <label htmlFor={`${id}-${key}`} className="font-semibold">
                {field.label}
              </label>
              <div className="flex items-center gap-3">
                <input
                  id={`${id}-${key}`}
                  name={key}
                  type={isDate ? "date" : "text"}
                  inputMode={field.kind === "load" ? "decimal" : undefined}
                  autoComplete="off"
                  maxLength={isDate ? undefined : 8}
                  placeholder={field.kind === "time" ? field.example : undefined}
                  min={isDate ? form.range.minDate : undefined}
                  max={isDate ? form.range.maxDate : undefined}
                  value={input[key] ?? ""}
                  onChange={(event) => change(key, event.target.value)}
                  aria-invalid={Boolean(errors[key])}
                  aria-describedby={`${id}-${key}-hint ${id}-${key}-error`}
                  className={`${inputClass} placeholder:text-bone/35 ${isDate ? "max-w-64 [color-scheme:dark]" : "max-w-40"}`}
                />
                {isDate ? null : (
                  <span id={`${id}-${key}-hint`} className="mt-2 text-bone/75">
                    {field.kind === "time" ? TESTS_PAGE.timeSuffix : TESTS_PAGE.loadSuffix}
                  </span>
                )}
              </div>
              {isDate ? (
                <p id={`${id}-${key}-hint`} className="mt-2 text-sm text-bone/70">
                  {TESTS_PAGE.dateHint}
                </p>
              ) : null}
              {key === "run5kTime" && seconds ? (
                <p className="mt-2 text-sm text-bone/85">{TESTS_PAGE.pace(run5kPace(seconds))}</p>
              ) : null}
              <FieldError id={`${id}-${key}-error`} message={errors[key]} />
            </div>
          </div>
        );
      })}

      <div>
        <label htmlFor={`${id}-comment`} className="font-semibold">
          {TESTS_PAGE.commentLabel}
        </label>
        <textarea
          id={`${id}-comment`}
          name="comment"
          rows={4}
          value={comment}
          onChange={(event) => {
            setComment(event.target.value);
            setErrors((current) => ({ ...current, comment: undefined }));
            setSaved(false);
          }}
          aria-invalid={Boolean(errors.comment)}
          aria-describedby={`${id}-comment-hint ${id}-comment-error`}
          className={inputClass}
        />
        <p id={`${id}-comment-hint`} className="mt-2 text-sm text-bone/70">
          {TESTS_PAGE.commentHint}
        </p>
        <FieldError id={`${id}-comment-error`} message={errors.comment} />
      </div>

      <p role="alert" className="min-h-5 font-semibold text-volt">
        {error ?? ""}
      </p>
      <p role="status" className={saved ? "font-semibold text-volt" : "sr-only"}>
        {saved ? TESTS_PAGE.saved : ""}
      </p>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="submit"
          disabled={busy !== null || !hydrated}
          aria-busy={busy === "submit"}
          className={buttonPrimary}
        >
          {busy === "submit"
            ? TESTS_PAGE.submitting
            : correcting
              ? TESTS_PAGE.submitCorrection
              : TESTS_PAGE.submit}
        </button>
        {correcting ? null : (
          <button
            type="button"
            disabled={busy !== null || !hydrated}
            aria-busy={busy === "save"}
            onClick={() => void send("save")}
            className={buttonSecondary}
          >
            {busy === "save" ? TESTS_PAGE.saving : TESTS_PAGE.save}
          </button>
        )}
        {onCancel ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={onCancel}
            className="underline underline-offset-4 hover:text-volt disabled:opacity-60"
          >
            {TESTS_PAGE.cancel}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** Convertidor opcional: solo muestra las libras, no llena ningún campo. */
function KilosConverter() {
  const id = useId();
  const [kilos, setKilos] = useState("");
  const value = /^\d{1,4}([.,]\d{1,2})?$/.test(kilos.trim())
    ? Number(kilos.trim().replace(",", "."))
    : null;
  return (
    <details className="border-2 border-bone/15 p-4">
      <summary className="cursor-pointer font-semibold">{TESTS_PAGE.converterTitle}</summary>
      <div className="mt-3">
        <label htmlFor={`${id}-kilos`}>{TESTS_PAGE.converterLabel}</label>
        <div className="flex items-center gap-3">
          <input
            id={`${id}-kilos`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            value={kilos}
            onChange={(event) => setKilos(event.target.value)}
            className={`${inputClass} max-w-32`}
          />
          <output htmlFor={`${id}-kilos`} className="mt-2 text-xl font-semibold">
            {value === null ? "" : TESTS_PAGE.converterResult(String(kilosToPounds(value)))}
          </output>
        </div>
      </div>
    </details>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} role="alert" className="mt-2 min-h-5 text-sm font-semibold text-volt">
      {message ?? ""}
    </p>
  );
}
