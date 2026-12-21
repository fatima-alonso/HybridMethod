"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { postJson } from "@/components/checkout/api";
import { DeliveryFields } from "@/components/delivery/DeliveryFields";
import {
  useDeliveryFields,
  type DeliveryRange,
  type DeliveryValues,
} from "@/components/delivery/useDeliveryFields";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { PANEL_DELIVERY } from "@/content/panel";
import type { DateString } from "@/utils/business-calendar";

/**
 * Entregas del plan en la ficha del cliente (Fase 10, DECISIONS A44): registrar la siguiente y, en
 * la más reciente, corregirla o quitarla. Cada una es un POST explícito y después se vuelve a
 * cargar la ficha.
 */

const linkButton = "underline underline-offset-4 hover:text-volt disabled:opacity-60";

type FormContext = { range: DeliveryRange; previousEndsOn: DateString | null };

/** POST a `/api/panel/deliveries…`, con sus estados. Sin sesión, lleva a Entrar. */
function useDeliveryRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function send(path: string, body: unknown): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    const result = await postJson(`/api/panel/deliveries${path}`, body);
    setBusy(false);
    if (result.ok) {
      router.refresh();
      return true;
    }
    if (result.status === 401) {
      router.replace("/panel/entrar");
      return false;
    }
    setError(
      result.status === 0
        ? PANEL_DELIVERY.networkError
        : result.message || PANEL_DELIVERY.genericError,
    );
    return false;
  }

  return { busy, error, clearError: () => setError(null), send };
}

/** "Registrar entrega": abre el formulario del siguiente bloque. */
export function RegisterDelivery({
  customerId,
  latestBlockId,
  highlighted,
  ...context
}: FormContext & {
  customerId: string;
  latestBlockId: string | null;
  /** Botón principal si el cliente necesita plan. */
  highlighted: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const request = useDeliveryRequest();
  const hydrated = useHydrated();

  if (open) {
    return (
      <DeliveryEditor
        {...context}
        initial={{ deliveredOn: context.range.maxDate, weeks: null }}
        submitLabel={PANEL_DELIVERY.confirm}
        request={request}
        onCancel={() => setOpen(false)}
        onSubmit={async (values) => {
          if (await request.send("", { customerId, latestBlockId, ...values })) {
            setSaved(true);
            setOpen(false);
          }
        }}
      />
    );
  }
  return (
    <div className="space-y-3">
      <Saved message={saved ? PANEL_DELIVERY.saved : null} />
      <button
        type="button"
        disabled={!hydrated}
        onClick={() => {
          setSaved(false);
          setOpen(true);
        }}
        className={`w-full sm:w-auto ${highlighted ? buttonPrimary : buttonSecondary}`}
      >
        {PANEL_DELIVERY.open}
      </button>
    </div>
  );
}

/** "Corregir entrega" y "Quitar este registro", solo en el bloque más reciente. */
export function LatestBlockActions({
  blockId,
  deliveredOn,
  weeks,
  ...context
}: FormContext & { blockId: string; deliveredOn: string; weeks: number | null }) {
  const [mode, setMode] = useState<"idle" | "correct" | "remove">("idle");
  const [corrected, setCorrected] = useState(false);
  const request = useDeliveryRequest();
  const hydrated = useHydrated();

  function change(next: "idle" | "correct" | "remove") {
    request.clearError();
    setCorrected(false);
    setMode(next);
  }

  if (mode === "correct") {
    return (
      <DeliveryEditor
        {...context}
        initial={{ deliveredOn, weeks }}
        submitLabel={PANEL_DELIVERY.confirmCorrection}
        request={request}
        onCancel={() => change("idle")}
        onSubmit={async (values) => {
          if (await request.send("/correct", { blockId, ...values })) {
            setMode("idle");
            setCorrected(true);
          }
        }}
      />
    );
  }
  if (mode === "remove") {
    return (
      <div role="group" aria-label={PANEL_DELIVERY.remove} className="space-y-4">
        <p>{PANEL_DELIVERY.removeQuestion}</p>
        <RequestError message={request.error} />
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={request.busy}
            aria-busy={request.busy}
            onClick={() => void request.send("/remove", { blockId })}
            className={buttonSecondary}
          >
            {request.busy ? PANEL_DELIVERY.removing : PANEL_DELIVERY.confirmRemove}
          </button>
          <button
            type="button"
            autoFocus
            disabled={request.busy}
            onClick={() => change("idle")}
            className={linkButton}
          >
            {PANEL_DELIVERY.cancel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Saved message={corrected ? PANEL_DELIVERY.corrected : null} />
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => change("correct")}
          className={linkButton}
        >
          {PANEL_DELIVERY.correct}
        </button>
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => change("remove")}
          className={linkButton}
        >
          {PANEL_DELIVERY.remove}
        </button>
      </div>
    </div>
  );
}

function DeliveryEditor({
  range,
  previousEndsOn,
  initial,
  submitLabel,
  request,
  onSubmit,
  onCancel,
}: FormContext & {
  initial: { deliveredOn: string; weeks: number | null };
  submitLabel: string;
  request: ReturnType<typeof useDeliveryRequest>;
  onSubmit: (values: DeliveryValues) => Promise<void>;
  onCancel: () => void;
}) {
  const fields = useDeliveryFields(range, initial);
  return (
    <form
      method="post"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const values = fields.validate();
        if (values) void onSubmit(values);
      }}
      className="space-y-4"
    >
      <DeliveryFields fields={fields} previousEndsOn={previousEndsOn} />
      <RequestError message={request.error} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={request.busy}
          aria-busy={request.busy}
          className={buttonPrimary}
        >
          {request.busy ? PANEL_DELIVERY.confirming : submitLabel}
        </button>
        <button
          type="button"
          disabled={request.busy}
          onClick={() => {
            request.clearError();
            onCancel();
          }}
          className={linkButton}
        >
          {PANEL_DELIVERY.cancel}
        </button>
      </div>
    </form>
  );
}

function RequestError({ message }: { message: string | null }) {
  return (
    <p role="alert" className="text-sm font-semibold text-volt">
      {message ?? ""}
    </p>
  );
}

function Saved({ message }: { message: string | null }) {
  return message ? (
    <p role="status" className="font-semibold text-volt">
      {message}
    </p>
  ) : null;
}
