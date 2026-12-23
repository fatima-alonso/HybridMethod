"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { inputClass } from "@/components/transfer/styles";
import { PANEL_CUSTOMERS, PANEL_TRANSFERS } from "@/content/panel";
import { approvalPinSchema } from "@/lib/validations";
import { formatBusinessDate } from "@/utils/format";
import { panelLoginPath } from "@/utils/panel-links";

/** Una transferencia sin pagar, ya lista para mostrarse. */
export type TransferListEntry = {
  contractId: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  /** Ficha del cliente; `null` si nunca ha pagado un mes (todavía no tiene). */
  profileHref: string | null;
  whatsappHref: string;
  programSlug: string;
  programName: string;
  /** Lo que se le mostró a Ferro: el servidor lo compara con la BD antes de confirmar. */
  amount: string;
  amountLabel: string;
  waitingLabel: string;
  requestedLabel: string;
};

type Confirmed = { status: string; serviceStartDate: string; serviceEndDate: string };

/**
 * Transferencias por confirmar o vencidas (Fase 14, DECISIONS B20 b, A49). "Confirmar pago" abre el
 * PIN en la misma fila; solo "Sí, confirmar pago" llama al servidor, "Cancelar" no envía nada. Al
 * confirmar, la fila desaparece y el resultado queda arriba de la lista.
 */
export function TransferList({
  transfers,
  empty,
}: {
  transfers: TransferListEntry[];
  empty: ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();

  function open(contractId: string | null) {
    setNotice(null);
    setProblem(null);
    setOpenId(contractId);
  }

  return (
    <>
      <p role="status" className={notice ? "mt-6 border-2 border-volt p-5 font-semibold" : ""}>
        {notice}
      </p>
      <p role="alert" className={problem ? "mt-6 border-2 border-volt p-5 font-semibold" : ""}>
        {problem}
      </p>
      {transfers.length === 0 ? (
        empty
      ) : (
        <ul className="mt-6 divide-y divide-bone/10 border-y border-bone/10">
          {transfers.map((transfer) => (
            <TransferRow
              key={transfer.contractId}
              transfer={transfer}
              open={openId === transfer.contractId}
              onOpen={() => open(transfer.contractId)}
              onCancel={() => open(null)}
              onConfirmed={({ status, serviceStartDate, serviceEndDate }) => {
                const message =
                  status === "scheduled"
                    ? PANEL_TRANSFERS.confirmedScheduled
                    : PANEL_TRANSFERS.confirmed;
                setOpenId(null);
                setNotice(
                  message(
                    transfer.customerName,
                    formatBusinessDate(serviceStartDate),
                    formatBusinessDate(serviceEndDate),
                  ),
                );
                router.refresh();
              }}
              onOutdated={(message) => {
                // Ya no es la transferencia que se veía: se cierra el PIN y se muestra la actual.
                setOpenId(null);
                setProblem(message);
                router.refresh();
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function TransferRow({
  transfer,
  open,
  onOpen,
  onCancel,
  onConfirmed,
  onOutdated,
}: {
  transfer: TransferListEntry;
  open: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onConfirmed: (result: Confirmed) => void;
  onOutdated: (message: string) => void;
}) {
  const hydrated = useHydrated();
  const customer = (
    <>
      <span className="block truncate text-lg font-semibold group-hover:text-volt">
        {transfer.customerName}
      </span>
      <span className="block truncate text-sm text-bone/70">{transfer.customerEmail}</span>
    </>
  );
  return (
    <li className="py-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_11rem_auto]">
        {transfer.profileHref ? (
          <Link
            href={transfer.profileHref}
            aria-label={PANEL_CUSTOMERS.viewCustomer(transfer.customerName)}
            className="group min-w-0"
          >
            {customer}
          </Link>
        ) : (
          <div className="min-w-0">{customer}</div>
        )}
        <a
          href={transfer.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={PANEL_CUSTOMERS.openWhatsApp(transfer.customerName)}
          className="inline-flex size-11 items-center justify-center justify-self-end border-2 border-bone/20 hover:border-volt hover:text-volt lg:order-last lg:col-start-5"
        >
          <WhatsAppIcon className="size-5" />
        </a>
        <div>
          <span className="text-lg font-semibold">{transfer.amountLabel}</span>
          <span className="block text-sm text-bone/70">{transfer.programName}</span>
        </div>
        <div className="text-right lg:text-left">
          <span className="block font-semibold" title={transfer.requestedLabel}>
            {transfer.waitingLabel}
          </span>
          <span className="block font-mono text-sm text-bone/70">{transfer.reference}</span>
        </div>
        {open ? null : (
          <button
            type="button"
            disabled={!hydrated}
            onClick={onOpen}
            aria-label={PANEL_TRANSFERS.openLabel(transfer.reference)}
            className={`col-span-2 lg:col-span-1 lg:col-start-4 ${buttonSecondary}`}
          >
            {PANEL_TRANSFERS.open}
          </button>
        )}
      </div>
      {open ? (
        <ConfirmForm
          transfer={transfer}
          onCancel={onCancel}
          onConfirmed={onConfirmed}
          onOutdated={onOutdated}
        />
      ) : null}
    </li>
  );
}

function ConfirmForm({
  transfer,
  onCancel,
  onConfirmed,
  onOutdated,
}: {
  transfer: TransferListEntry;
  onCancel: () => void;
  onConfirmed: (result: Confirmed) => void;
  onOutdated: (message: string) => void;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const id = useId();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = approvalPinSchema.safeParse(pin);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? PANEL_TRANSFERS.genericError);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await postJson<Confirmed>("/api/panel/transfers/confirm", {
      contractId: transfer.contractId,
      programSlug: transfer.programSlug,
      amount: transfer.amount,
      pin: parsed.data,
    });
    setBusy(false);
    setPin("");
    if (result.ok) {
      onConfirmed(result.data);
      return;
    }
    if (result.status === 401) {
      router.replace(panelLoginPath({ section: "transferencias" }));
      return;
    }
    const message =
      result.status === 0
        ? PANEL_TRANSFERS.networkError
        : result.message || PANEL_TRANSFERS.genericError;
    if (result.status === 404 || result.status === 409) onOutdated(message);
    else setError(message);
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-question`}
      className="mt-5 space-y-4 border-l-4 border-volt bg-ink-soft p-5"
    >
      <p id={`${id}-question`} className="text-lg font-semibold break-words">
        {PANEL_TRANSFERS.question(transfer.amountLabel, transfer.customerName)}
      </p>
      <div>
        <label htmlFor={`${id}-pin`} className="font-semibold">
          {PANEL_TRANSFERS.pinLabel}
        </label>
        <input
          id={`${id}-pin`}
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={12}
          value={pin}
          onChange={(event) => {
            setPin(event.target.value);
            setError(null);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
          className={`${inputClass} max-w-60 font-mono tracking-[0.3em]`}
        />
        <p id={`${id}-error`} role="alert" className="mt-2 min-h-5 text-sm font-semibold text-volt">
          {error ?? ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} aria-busy={busy} className={buttonPrimary}>
          {busy ? PANEL_TRANSFERS.submitting : PANEL_TRANSFERS.submit}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="underline underline-offset-4 hover:text-volt disabled:opacity-60"
        >
          {PANEL_TRANSFERS.cancel}
        </button>
      </div>
    </form>
  );
}
