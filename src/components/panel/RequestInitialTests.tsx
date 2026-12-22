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

type CreatedLink = { url: string; programName: string; expiresAt: string };

/**
 * "Pedir pruebas iniciales" en la ficha (Fase 12, DECISIONS A47): crea el enlace del cliente y lo
 * muestra una sola vez para copiarlo. El servidor solo guarda su hash.
 */
export function RequestInitialTests({ customerId, open }: { customerId: string; open: boolean }) {
  const id = useId();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<CreatedLink | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const hydrated = useHydrated();

  async function create() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setCopied(null);
    const result = await postJson<CreatedLink>("/api/panel/initial-tests/link", { customerId });
    setBusy(false);
    if (result.ok) {
      setLink(result.data);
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
          <button type="button" onClick={() => void copy(link.url)} className={buttonSecondary}>
            {PANEL_TESTS.copy}
          </button>
          <p role="status" className="text-sm font-semibold text-volt">
            {copied ?? ""}
          </p>
        </div>
      ) : null}
      <p role="alert" className="text-sm font-semibold text-volt">
        {error ?? ""}
      </p>
      <button
        type="button"
        disabled={busy || !hydrated}
        aria-busy={busy}
        onClick={() => void create()}
        className={
          link || open
            ? "underline underline-offset-4 hover:text-volt disabled:opacity-60"
            : `w-full sm:w-auto ${buttonSecondary}`
        }
      >
        {busy ? PANEL_TESTS.requesting : link || open ? PANEL_TESTS.newLink : PANEL_TESTS.request}
      </button>
    </div>
  );
}
