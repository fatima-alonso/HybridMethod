"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import { PANEL_DELIVERY } from "@/content/panel";
import { formatDateString } from "@/content/plan-delivery";

type Props = {
  servicePeriodId: string;
  minDate: string;
  maxDate: string;
};

type Saved = { deliveredOn: string; alreadyRecorded: boolean };

/**
 * "Registrar entrega" en la ficha del cliente (Fase 9, DECISIONS A43): fecha (hoy por defecto) y
 * un POST explícito a `/api/panel/deliveries`. Después vuelve a cargar la ficha.
 */
export function DeliveryAction({ servicePeriodId, minDate, maxDate }: Props) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(maxDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const hydrated = useHydrated();
  const router = useRouter();
  const id = useId();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!date) {
      setError(PANEL_DELIVERY.dateLabel);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await postJson<Saved>("/api/panel/deliveries", {
      servicePeriodId,
      deliveredOn: date,
    });
    setBusy(false);
    if (result.ok) {
      setSaved(result.data);
      router.refresh();
      return;
    }
    if (result.status === 401) {
      router.replace("/panel/entrar");
      return;
    }
    setError(
      result.status === 0
        ? PANEL_DELIVERY.networkError
        : result.message || PANEL_DELIVERY.genericError,
    );
  }

  if (saved) {
    const day = formatDateString(saved.deliveredOn);
    return (
      <p role="status" className="font-semibold text-volt">
        {saved.alreadyRecorded ? PANEL_DELIVERY.alreadySaved(day) : PANEL_DELIVERY.saved(day)}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
        className={`w-full sm:w-auto ${buttonPrimary}`}
      >
        {PANEL_DELIVERY.open}
      </button>
    );
  }

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor={`${id}-date`} className="font-semibold">
          {PANEL_DELIVERY.dateLabel}
        </label>
        <input
          id={`${id}-date`}
          name="deliveredOn"
          type="date"
          value={date}
          min={minDate}
          max={maxDate}
          onChange={(e) => {
            setDate(e.target.value);
            setError(null);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-hint ${id}-error`}
          className={`${inputClass} max-w-64 [color-scheme:dark]`}
        />
        <p id={`${id}-hint`} className="mt-2 text-sm text-bone/70">
          {PANEL_DELIVERY.dateHint}
        </p>
        <p id={`${id}-error`} role="alert" className="mt-2 min-h-5 text-sm font-semibold text-volt">
          {error ?? ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} aria-busy={busy} className={buttonPrimary}>
          {busy ? PANEL_DELIVERY.confirming : PANEL_DELIVERY.confirm}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="underline underline-offset-4 hover:text-volt"
        >
          {PANEL_DELIVERY.cancel}
        </button>
      </div>
    </form>
  );
}
