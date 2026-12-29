"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

import { post, postJson, type ApiResult } from "@/components/checkout/api";
import { DeliveryFields } from "@/components/delivery/DeliveryFields";
import {
  useDeliveryFields,
  type DeliveryRange,
  type DeliveryValues,
} from "@/components/delivery/useDeliveryFields";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { PANEL_DELIVERY, PLAN_EMAIL } from "@/content/panel";
import type { DateString } from "@/utils/business-calendar";

import { PlanEmailFields, usePlanEmailFields, type PlanEmailValues } from "./PlanEmailFields";

/**
 * Entregas del plan en la ficha del cliente (Fase 10, DECISIONS A44): registrar la siguiente y, en
 * la más reciente, corregirla o quitarla. Con el plan en PDF por correo al cliente (Fase 11,
 * DECISIONS A45), que pide el PIN. Cada acción es un POST explícito y después se vuelve a cargar
 * la ficha.
 */

type Mode = "idle" | "send" | "correct" | "remove";

const linkButton = "underline underline-offset-4 hover:text-volt disabled:opacity-60";

type DeliveryResponse = { emailed?: boolean };

/** Los datos y el PDF en un `multipart/form-data`; `X-HM-Panel` lo exige el servidor (CSRF). */
function postPlan(url: string, body: unknown, { file, message, pin }: PlanEmailValues) {
  const form = new FormData();
  form.set("data", JSON.stringify({ ...(body as object), message, pin }));
  form.set("file", file);
  return post<DeliveryResponse>(url, { headers: { "X-HM-Panel": "1" }, body: form });
}

type FormContext = {
  range: DeliveryRange;
  previousEndsOn: DateString | null;
  /** Días hábiles antes del fin del plan en que vuelve a "Pendientes de plan". */
  noticeDays: number;
};

/** POST a `/api/panel/deliveries…`, con sus estados. Sin sesión, lleva a Entrar. */
function useDeliveryRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  /** La respuesta si todo salió bien; si no, `null` y el error queda en `error`. */
  async function send(
    path: string,
    body: unknown,
    plan?: PlanEmailValues,
  ): Promise<DeliveryResponse | null> {
    if (busy) return null;
    setBusy(true);
    setError(null);
    const url = `/api/panel/deliveries${path}`;
    const result: ApiResult<DeliveryResponse> = plan
      ? await postPlan(url, body, plan)
      : await postJson(url, body);
    setBusy(false);
    if (result.ok) {
      router.refresh();
      return result.data;
    }
    if (result.status === 401) {
      router.replace("/panel/entrar");
      return null;
    }
    // El intento fallido quedó registrado: la ficha ya puede avisar que el plan no se envió.
    if (result.error === "email_failed") router.refresh();
    setError(
      result.status === 0
        ? PANEL_DELIVERY.networkError
        : result.message || PANEL_DELIVERY.genericError,
    );
    return null;
  }

  return { busy, error, clearError: () => setError(null), send };
}

/** "Registrar entrega": abre el formulario del siguiente bloque, con el envío del plan. */
export function RegisterDelivery({
  customerId,
  customerEmail,
  latestBlockId,
  planNotSent,
  highlighted,
  early = false,
  testResults,
  ...context
}: FormContext & {
  customerId: string;
  customerEmail: string;
  latestBlockId: string | null;
  /** El último intento de enviar el plan más reciente no salió. */
  planNotSent: boolean;
  /** Botón principal si el cliente necesita plan. */
  highlighted: boolean;
  /** Su plan actual sigue en curso: solo un enlace discreto para adelantar el siguiente. */
  early?: boolean;
  /** Últimas pruebas iniciales del cliente, para tenerlas a la vista al registrar (Fase 12). */
  testResults?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [sendsPlan, setSendsPlan] = useState(true);
  const [saved, setSaved] = useState<{ message: string; failed?: boolean } | null>(null);
  const request = useDeliveryRequest();
  const plan = usePlanEmailFields();
  const hydrated = useHydrated();

  if (open) {
    return (
      <>
        {testResults}
        <DeliveryEditor
          {...context}
          initial={{ deliveredOn: context.range.maxDate, weeks: null }}
          submitLabel={sendsPlan ? PANEL_DELIVERY.confirmAndSend : PANEL_DELIVERY.confirm}
          request={request}
          onCancel={() => {
            plan.reset();
            setOpen(false);
          }}
          onSubmit={async (values) => {
            // Los dos se validan siempre, para marcar todos los errores a la vez.
            const attached = sendsPlan ? plan.validate() : undefined;
            if (!values || attached === null) return;
            const body = { customerId, latestBlockId, ...values };
            const result = await request.send(attached ? "/email" : "", body, attached);
            plan.clearPin();
            if (!result) return;
            setSaved(
              !attached
                ? { message: PANEL_DELIVERY.saved }
                : result.emailed
                  ? { message: PANEL_DELIVERY.savedAndSent(customerEmail) }
                  : { message: PANEL_DELIVERY.savedNotSent, failed: true },
            );
            plan.reset();
            setOpen(false);
          }}
        >
          <label className="flex cursor-pointer items-center gap-3 font-semibold">
            <input
              type="checkbox"
              checked={sendsPlan}
              onChange={(event) => {
                request.clearError();
                setSendsPlan(event.target.checked);
              }}
              className="size-5 accent-volt"
            />
            {PLAN_EMAIL.checkbox}
          </label>
          {sendsPlan ? <PlanEmailFields fields={plan} customerEmail={customerEmail} /> : null}
        </DeliveryEditor>
      </>
    );
  }
  return (
    <div className="space-y-3">
      {saved?.failed ? (
        // Solo mientras la ficha diga lo mismo: si después se reenvía y sale, el aviso se quita.
        <RequestError message={planNotSent ? saved.message : null} />
      ) : (
        <Saved message={saved?.message ?? null} />
      )}
      <button
        type="button"
        disabled={!hydrated}
        onClick={() => {
          setSaved(null);
          setOpen(true);
        }}
        className={
          early ? linkButton : `w-full sm:w-auto ${highlighted ? buttonPrimary : buttonSecondary}`
        }
      >
        {early ? PANEL_DELIVERY.openEarly : PANEL_DELIVERY.open}
      </button>
    </div>
  );
}

/**
 * Enviar el plan (o reenviarlo), "Corregir entrega" y "Quitar este registro", solo en el bloque más
 * reciente.
 */
export function LatestBlockActions({
  blockId,
  deliveredOn,
  weeks,
  customerEmail,
  planSent,
  planNotSent,
  ...context
}: FormContext & {
  blockId: string;
  deliveredOn: string;
  weeks: number | null;
  customerEmail: string;
  /** Ya se le envió el plan de este bloque al menos una vez. */
  planSent: boolean;
  /** El último intento de envío no salió, o no se sabe si salió. */
  planNotSent: boolean;
}) {
  const [mode, setMode] = useState<Mode>("idle");
  const [done, setDone] = useState<string | null>(null);
  const request = useDeliveryRequest();
  const plan = usePlanEmailFields();
  const hydrated = useHydrated();

  function change(next: Mode) {
    request.clearError();
    plan.reset();
    setDone(null);
    setMode(next);
  }

  if (mode === "send") {
    return (
      <form
        method="post"
        noValidate
        onSubmit={async (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const attached = plan.validate();
          if (!attached) return;
          const result = await request.send("/resend", { blockId }, attached);
          // Si no salió, el PDF y el mensaje siguen ahí para intentarlo de nuevo.
          plan.clearPin();
          if (!result) return;
          change("idle");
          setDone(PLAN_EMAIL.sent(customerEmail));
        }}
        className="space-y-4"
      >
        <PlanEmailFields fields={plan} customerEmail={customerEmail} />
        <FormFooter
          request={request}
          submitLabel={PLAN_EMAIL.submit}
          busyLabel={PLAN_EMAIL.sending}
          onCancel={() => change("idle")}
        />
      </form>
    );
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
          if (values && (await request.send("/correct", { blockId, ...values }))) {
            setMode("idle");
            setDone(planSent ? PANEL_DELIVERY.correctedAfterSending : PANEL_DELIVERY.corrected);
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
      <Saved message={done} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {weeks ? (
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => change("send")}
            className={planNotSent ? buttonPrimary : linkButton}
          >
            {planNotSent
              ? PLAN_EMAIL.open.retry
              : planSent
                ? PLAN_EMAIL.open.again
                : PLAN_EMAIL.open.first}
          </button>
        ) : null}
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
  noticeDays,
  initial,
  submitLabel,
  request,
  onSubmit,
  onCancel,
  children,
}: FormContext & {
  initial: { deliveredOn: string; weeks: number | null };
  submitLabel: string;
  request: ReturnType<typeof useDeliveryRequest>;
  /** `null` si la fecha o la duración no son válidas (ya se marcaron los errores). */
  onSubmit: (values: DeliveryValues | null) => Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const fields = useDeliveryFields(range, initial);
  return (
    <form
      method="post"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void onSubmit(fields.validate());
      }}
      className="space-y-4"
    >
      <DeliveryFields fields={fields} previousEndsOn={previousEndsOn} noticeDays={noticeDays} />
      {children}
      <FormFooter
        request={request}
        submitLabel={submitLabel}
        busyLabel={PANEL_DELIVERY.confirming}
        onCancel={onCancel}
      />
    </form>
  );
}

/** El error de la solicitud, el botón principal y "Cancelar". */
function FormFooter({
  request,
  submitLabel,
  busyLabel,
  onCancel,
}: {
  request: ReturnType<typeof useDeliveryRequest>;
  submitLabel: string;
  busyLabel: string;
  onCancel: () => void;
}) {
  return (
    <>
      <RequestError message={request.error} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={request.busy}
          aria-busy={request.busy}
          className={buttonPrimary}
        >
          {request.busy ? busyLabel : submitLabel}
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
    </>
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
