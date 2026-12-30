"use client";

import { useState } from "react";

import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { FLOW_ERRORS } from "@/content/checkout";
import { LEFT_STEP, WAITING_STEP, WAITLIST_PAYMENT_LABELS } from "@/content/places";

import { postJson, type WaitlistJoined } from "./api";
import { StepHeading } from "./StepHeading";

type Props = {
  joined: WaitlistJoined;
  /** Cierra el flujo y regresa al inicio de la página. */
  onDone: () => void;
};

/** Ya está en la lista de espera (Fase 17, DECISIONS A53), con "Salir de la lista". */
export function WaitingStep({ joined, onDone }: Props) {
  const [asking, setAsking] = useState(false);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await postJson("/api/waitlist/leave", {});
    setBusy(false);
    if (result.ok) setLeft(true);
    else
      setError(result.status === 0 ? FLOW_ERRORS.network : result.message || FLOW_ERRORS.generic);
  }

  if (left) {
    return (
      <div className="space-y-6">
        <StepHeading title={LEFT_STEP.title} />
        <p className="text-bone/85">{LEFT_STEP.lead}</p>
        <button type="button" onClick={onDone} className={`w-full sm:w-auto ${buttonSecondary}`}>
          {LEFT_STEP.done}
        </button>
      </div>
    );
  }

  const labels = WAITLIST_PAYMENT_LABELS as Record<string, string>;
  const link = "font-semibold underline underline-offset-4 hover:text-volt disabled:opacity-60";
  return (
    <div className="space-y-6">
      <StepHeading title={WAITING_STEP.title} />
      <p className="text-bone/85">
        {WAITING_STEP.lead(joined.firstName)}
        <strong className="break-words text-bone">{joined.email}</strong>
        {WAITING_STEP.leadEnd}
      </p>
      <dl className="space-y-3 border-2 border-bone/25 p-4">
        <div>
          <dt className="text-sm text-bone/70">{WAITING_STEP.programLabel}</dt>
          <dd className="font-semibold">{joined.programName}</dd>
        </div>
        <div>
          <dt className="text-sm text-bone/70">{WAITING_STEP.paymentLabel}</dt>
          <dd className="font-semibold">{labels[joined.paymentType] ?? joined.paymentType}</dd>
        </div>
      </dl>
      <p className="text-bone/85">{WAITING_STEP.note}</p>
      {joined.whatsappUrl ? (
        <a
          href={joined.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`w-full sm:w-auto ${buttonSecondary}`}
        >
          {WAITING_STEP.whatsapp}
          <span className="sr-only"> (se abre en una pestaña nueva)</span>
        </a>
      ) : null}
      {asking ? (
        <div className="space-y-4 border-l-4 border-volt pl-4">
          <p className="font-semibold">{WAITING_STEP.leaveQuestion}</p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={busy}
              aria-busy={busy}
              onClick={leave}
              className={buttonPrimary}
            >
              {WAITING_STEP.leaveConfirm}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={link}>
              {WAITING_STEP.leaveCancel}
            </button>
          </div>
        </div>
      ) : (
        <p>
          <button type="button" onClick={() => setAsking(true)} className={link}>
            {WAITING_STEP.leave}
          </button>
        </p>
      )}
      <p role="alert" className="min-h-6 font-semibold text-volt">
        {error ?? ""}
      </p>
    </div>
  );
}
