"use client";

import { useState, type FormEvent } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { DELIVERY_FIELDS, DELIVERY_PAGE, formatDateString } from "@/content/plan-delivery";
import type { DateString } from "@/utils/business-calendar";

import { DeliveryFields } from "./DeliveryFields";
import { useDeliveryFields, type DeliveryRange } from "./useDeliveryFields";

type Props = {
  token: string;
  range: DeliveryRange;
  previousEndsOn: DateString | null;
};

type Confirmed = {
  deliveredOn: string;
  startsOn: string;
  endsOn: string | null;
  alreadyRecorded: boolean;
};

/**
 * Fecha de entrega (hoy por defecto), duración y "Confirmar entrega" (SDD §7.8). Solo el botón
 * envía algo al servidor; abrir la página no registra nada.
 */
export function DeliveryForm({ token, range, previousEndsOn }: Props) {
  const fields = useDeliveryFields(range, { deliveredOn: range.maxDate, weeks: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const hydrated = useHydrated();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const values = fields.validate();
    if (!values) return;
    setBusy(true);
    const result = await postJson<Confirmed>("/api/plan-delivery/confirm", { token, ...values });
    setBusy(false);
    if (result.ok) {
      setConfirmed(result.data);
      return;
    }
    setError(
      result.status === 0
        ? DELIVERY_FIELDS.networkError
        : result.message || DELIVERY_FIELDS.genericError,
    );
  }

  if (confirmed) {
    return (
      <div role="status" className="space-y-2 border-2 border-volt p-5">
        <h2 className="font-display text-3xl font-extrabold text-volt uppercase">
          {confirmed.alreadyRecorded ? DELIVERY_PAGE.alreadyTitle : DELIVERY_PAGE.confirmedTitle}
        </h2>
        <p>{DELIVERY_PAGE.confirmed(formatDateString(confirmed.deliveredOn))}</p>
        {confirmed.endsOn ? (
          <p>
            {DELIVERY_FIELDS.preview(
              formatDateString(confirmed.startsOn),
              formatDateString(confirmed.endsOn),
            )}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="space-y-5">
      <DeliveryFields fields={fields} previousEndsOn={previousEndsOn} />
      <p role="alert" className="min-h-5 text-sm font-semibold text-volt">
        {error ?? ""}
      </p>
      <button
        type="submit"
        disabled={busy || !hydrated}
        aria-busy={busy}
        className={`w-full sm:w-auto ${buttonPrimary}`}
      >
        {busy ? DELIVERY_PAGE.confirming : DELIVERY_PAGE.confirm}
      </button>
    </form>
  );
}
