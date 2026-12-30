"use client";

import { useState } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { RENEWAL_OPT_OUT_PAGE } from "@/content/renewal";

/** "Dejar de recibirlos" (Fase 16, DECISIONS A51). Solo el botón llama al servidor. */
export function RenewalOptOut({ token, optedOut }: { token: string; optedOut: boolean }) {
  const [done, setDone] = useState(optedOut);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useHydrated();

  async function stop() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await postJson("/api/renewal-reminders/stop", { token });
    setBusy(false);
    if (result.ok) {
      setDone(true);
      return;
    }
    setError(
      result.status === 0
        ? RENEWAL_OPT_OUT_PAGE.networkError
        : result.message || RENEWAL_OPT_OUT_PAGE.genericError,
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-5xl sm:text-6xl">{RENEWAL_OPT_OUT_PAGE.title}</h1>
      {/* Siempre presente, para que los lectores de pantalla anuncien el resultado. */}
      <div role="status">
        {done ? (
          <div className="space-y-3 border-2 border-volt p-5">
            <h2 className="text-3xl text-volt">{RENEWAL_OPT_OUT_PAGE.doneTitle}</h2>
            <p>{RENEWAL_OPT_OUT_PAGE.done}</p>
          </div>
        ) : null}
      </div>
      {done ? null : (
        <>
          <p className="text-lg text-bone/85">{RENEWAL_OPT_OUT_PAGE.consequence}</p>
          <button
            type="button"
            onClick={stop}
            disabled={busy || !hydrated}
            aria-busy={busy}
            className={`w-full sm:w-auto ${buttonPrimary}`}
          >
            {busy ? RENEWAL_OPT_OUT_PAGE.submitting : RENEWAL_OPT_OUT_PAGE.submit}
          </button>
          <p role="alert" className="min-h-5 font-semibold text-volt">
            {error ?? ""}
          </p>
        </>
      )}
    </div>
  );
}
