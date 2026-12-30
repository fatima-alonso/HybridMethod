"use client";

import Link from "next/link";
import { useState } from "react";

import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { DECLINE_PAGE, WAITLIST_API_MESSAGES } from "@/content/places";

import { postJson } from "./api";

/** "Ya no me interesa" (Fase 17, DECISIONS A53). Solo el botón llama al servidor. */
export function DeclineOffer({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useHydrated();

  async function decline() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await postJson("/api/waitlist/decline", { token });
    setBusy(false);
    if (result.ok) {
      setDone(true);
      return;
    }
    setError(
      result.status === 0
        ? WAITLIST_API_MESSAGES.networkError
        : result.message || WAITLIST_API_MESSAGES.genericError,
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-5xl sm:text-6xl">{DECLINE_PAGE.title}</h1>
      <div role="status">
        {done ? (
          <div className="space-y-3 border-2 border-volt p-5">
            <h2 className="text-3xl text-volt">{DECLINE_PAGE.doneTitle}</h2>
            <p>{DECLINE_PAGE.done}</p>
          </div>
        ) : null}
      </div>
      {done ? null : (
        <>
          <p className="text-lg text-bone/85">{DECLINE_PAGE.consequence}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={decline}
              disabled={busy || !hydrated}
              aria-busy={busy}
              className={`w-full sm:w-auto ${buttonPrimary}`}
            >
              {busy ? DECLINE_PAGE.submitting : DECLINE_PAGE.submit}
            </button>
            <Link
              href={`/lugar/${token}`}
              prefetch={false}
              className={`w-full sm:w-auto ${buttonSecondary}`}
            >
              {DECLINE_PAGE.keep}
            </Link>
          </div>
          <p role="alert" className="min-h-5 font-semibold text-volt">
            {error ?? ""}
          </p>
        </>
      )}
    </div>
  );
}
