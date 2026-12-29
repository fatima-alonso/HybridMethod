"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import { PANEL_TESTS } from "@/content/initial-tests";
import { PANEL_DELIVERY } from "@/content/panel";
import { formatBusinessDate } from "@/utils/format";

const linkButton = "underline underline-offset-4 hover:text-volt disabled:opacity-60";

type CreatedLink = { url: string; programName: string; expiresAt: string };

/**
 * Pedir las pruebas iniciales desde la ficha (Fases 12 y 13, DECISIONS A47, A48). "Enviar enlace por
 * correo" se lo manda al cliente; "Pedir pruebas iniciales" crea el enlace y lo muestra una sola vez
 * para copiarlo (el servidor solo guarda su hash). "Cerrar" solo quita el
 * recuadro; "Cancelar enlace" lo desactiva.
 */
export function RequestInitialTests({
  customerId,
  customerEmail,
  open,
  waiting,
  canEmail,
}: {
  customerId: string;
  customerEmail: string;
  /** Tiene un enlace vigente. */
  open: boolean;
  /** Se esperan sus pruebas, aunque el enlace ya haya vencido. */
  waiting: boolean;
  canEmail: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<CreatedLink | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const hydrated = useHydrated();
  const hasLink = open || waiting || link !== null;

  /** POST a `/api/panel/initial-tests/…`. Sin sesión, lleva a Entrar. */
  async function send<T>(action: "link" | "email" | "cancel"): Promise<T | null> {
    if (busy) return null;
    setBusy(true);
    setError(null);
    setCopied(null);
    setNotice(null);
    const result = await postJson<T>(`/api/panel/initial-tests/${action}`, { customerId });
    setBusy(false);
    if (result.ok) {
      router.refresh();
      return result.data;
    }
    if (result.status === 401) {
      router.replace("/panel/entrar");
      return null;
    }
    setError(
      result.status === 0
        ? PANEL_DELIVERY.networkError
        : result.message || PANEL_DELIVERY.genericError,
    );
    return null;
  }

  async function create() {
    const created = await send<CreatedLink>("link");
    if (created) setLink(created);
  }

  async function email() {
    setEmailing(true);
    const sent = await send("email");
    setEmailing(false);
    if (sent) setNotice(PANEL_TESTS.emailSent(customerEmail));
  }

  async function cancel() {
    if (!(await send("cancel"))) return;
    setLink(null);
    setConfirming(false);
    setNotice(PANEL_TESTS.cancelled);
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(PANEL_TESTS.copied);
    } catch {
      setCopied(PANEL_TESTS.copyFailed);
    }
  }

  return (
    <div className="space-y-4">
      {link ? (
        <div className="space-y-3 border-l-4 border-volt pl-4">
          <p role="status">
            {PANEL_TESTS.linkReady(link.programName, formatBusinessDate(link.expiresAt))}
          </p>
          <label htmlFor={`${id}-link`} className="sr-only">
            {PANEL_TESTS.linkLabel}
          </label>
          <input
            id={`${id}-link`}
            readOnly
            value={link.url}
            onFocus={(event) => event.target.select()}
            className={`${inputClass} text-base`}
          />
          <p className="text-sm text-bone/75">{PANEL_TESTS.linkOnce}</p>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => void copy(link.url)} className={buttonSecondary}>
              {PANEL_TESTS.copy}
            </button>
            <button type="button" onClick={() => setLink(null)} className={linkButton}>
              {PANEL_TESTS.close}
            </button>
          </div>
          <p role="status" className="text-sm font-semibold text-volt">
            {copied ?? ""}
          </p>
        </div>
      ) : null}
      <p role="alert" className="text-sm font-semibold text-volt">
        {error ?? ""}
      </p>
      {notice ? (
        <p role="status" className="font-semibold text-volt">
          {notice}
        </p>
      ) : null}
      {confirming ? (
        <div role="group" aria-label={PANEL_TESTS.cancel} className="space-y-4">
          <p>{PANEL_TESTS.cancelQuestion}</p>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              disabled={busy}
              aria-busy={busy}
              onClick={() => void cancel()}
              className={buttonSecondary}
            >
              {busy ? PANEL_TESTS.cancelling : PANEL_TESTS.confirmCancel}
            </button>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => setConfirming(false)}
              className={linkButton}
            >
              {PANEL_TESTS.keep}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {canEmail ? (
            <button
              type="button"
              disabled={busy || !hydrated}
              aria-busy={emailing}
              onClick={() => void email()}
              className={`w-full sm:w-auto ${buttonSecondary}`}
            >
              {emailing
                ? PANEL_TESTS.sendingEmail
                : hasLink
                  ? PANEL_TESTS.resendEmail
                  : PANEL_TESTS.sendEmail}
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy || !hydrated}
            aria-busy={busy && !emailing}
            onClick={() => void create()}
            className={hasLink || canEmail ? linkButton : `w-full sm:w-auto ${buttonSecondary}`}
          >
            {busy && !emailing
              ? PANEL_TESTS.requesting
              : hasLink
                ? PANEL_TESTS.newLink
                : PANEL_TESTS.request}
          </button>
          {hasLink ? (
            <button
              type="button"
              disabled={busy || !hydrated}
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
              className={linkButton}
            >
              {PANEL_TESTS.cancel}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
