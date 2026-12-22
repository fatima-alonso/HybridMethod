"use client";

import { useEffect, useRef, useState } from "react";

import { buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { TESTS_PAGE } from "@/content/initial-tests";
import type { InitialTestsForm } from "@/services/initial-tests.service";
import { formatBusinessDate } from "@/utils/format";

import { ResultsTable } from "./ResultsTable";
import { TestsForm } from "./TestsForm";

/** El formulario tal como llega por JSON: las fechas, como texto. */
type Serialized<T> = { [K in keyof T]: T[K] extends Date | null ? T[K] | string : T[K] };
export type TestsFormData = Serialized<InitialTestsForm>;

/**
 * Página del cliente (Fase 12, RF-27, DECISIONS A47): llenar las pruebas, ver lo enviado y
 * corregirlo hasta que reciba su plan.
 */
export function InitialTestsFlow({ token, initial }: { token: string; initial: TestsFormData }) {
  const [form, setForm] = useState(initial);
  const [correcting, setCorrecting] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const hydrated = useHydrated();
  const showsForm = form.editable && (!form.submittedAt || correcting);

  // Al pasar del formulario a lo enviado (o al revés), la página empieza desde el título.
  const previous = useRef(showsForm);
  useEffect(() => {
    if (previous.current === showsForm) return;
    previous.current = showsForm;
    title.current?.focus();
  }, [showsForm]);

  const heading = (text: string) => (
    <h1 ref={title} tabIndex={-1} className="text-5xl focus:outline-none sm:text-6xl">
      {text}
    </h1>
  );

  if (showsForm) {
    return (
      <div className="space-y-6">
        {heading(TESTS_PAGE.title)}
        <p className="text-lg text-bone/85">
          {TESTS_PAGE.greeting(form.firstName, form.programName)}
        </p>
        <p className="text-sm text-bone/75">
          {form.submittedAt ? null : `${TESTS_PAGE.draftNote} `}
          {TESTS_PAGE.linkExpires(formatBusinessDate(form.expiresAt))}
        </p>
        <TestsForm
          token={token}
          form={form}
          onSubmitted={(next) => {
            setForm(next);
            setCorrecting(false);
          }}
          onCancel={correcting ? () => setCorrecting(false) : undefined}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {heading(form.editable ? TESTS_PAGE.submittedTitle : TESTS_PAGE.closedTitle)}
      {form.submittedAt ? (
        <>
          <p className="text-bone/85">
            {TESTS_PAGE.submittedOn(formatBusinessDate(form.submittedAt))}
            {form.correctedAt
              ? ` ${TESTS_PAGE.correctedOn(formatBusinessDate(form.correctedAt))}`
              : null}{" "}
            {form.editable ? TESTS_PAGE.submittedNote : TESTS_PAGE.closedNote}
          </p>
          <ResultsTable rows={form.rows} />
          {form.comment ? (
            <div className="space-y-1">
              <h2 className="text-2xl">{TESTS_PAGE.commentTitle}</h2>
              <p className="break-words whitespace-pre-line text-bone/85">{form.comment}</p>
            </div>
          ) : null}
          {form.editable ? (
            <button
              type="button"
              disabled={!hydrated}
              onClick={() => setCorrecting(true)}
              className={`w-full sm:w-auto ${buttonSecondary}`}
            >
              {TESTS_PAGE.correct}
            </button>
          ) : null}
        </>
      ) : (
        <p className="text-bone/85">{TESTS_PAGE.closedWithoutResults}</p>
      )}
    </div>
  );
}
