"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { postJson } from "@/components/checkout/api";
import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import { PANEL_LOGIN } from "@/content/panel";

/**
 * Inicio de sesión del panel (Fase 9, DECISIONS B20 a, A43): correo → código del correo + PIN.
 * El navegador solo envía lo que escribe Ferro; la sesión queda en una cookie `httpOnly`.
 */
export function PanelLoginForm({ redirectTo }: { redirectTo: string }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const hydrated = useHydrated();
  const router = useRouter();
  const id = useId();

  function failure(status: number, message: string) {
    setError(status === 0 ? PANEL_LOGIN.networkError : message || PANEL_LOGIN.genericError);
  }

  async function requestCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await postJson<{ message: string }>("/api/panel/login/request", { email });
    setBusy(false);
    if (!result.ok) {
      failure(result.status, result.message);
      return;
    }
    setNotice(PANEL_LOGIN.codeSent(email.trim()));
    setStep("code");
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await postJson<{ expiresAt: string }>("/api/panel/login/confirm", {
      email,
      code,
      pin,
    });
    if (result.ok) {
      router.replace(redirectTo);
      router.refresh();
      return;
    }
    setBusy(false);
    setPin("");
    failure(result.status, result.message);
  }

  const errorLine = (
    <p id={`${id}-error`} role="alert" className="min-h-5 text-sm font-semibold text-volt">
      {error ?? ""}
    </p>
  );

  if (step === "email") {
    return (
      <form method="post" noValidate onSubmit={requestCode} className="space-y-5">
        <p className="text-bone/85">{PANEL_LOGIN.intro}</p>
        <div>
          <label htmlFor={`${id}-email`} className="font-semibold">
            {PANEL_LOGIN.emailLabel}
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={`${id}-error`}
            className={inputClass}
          />
        </div>
        {errorLine}
        <button
          type="submit"
          disabled={busy || !hydrated || !email.trim()}
          aria-busy={busy}
          className={`w-full ${buttonPrimary}`}
        >
          {busy ? PANEL_LOGIN.sending : PANEL_LOGIN.sendCode}
        </button>
      </form>
    );
  }

  return (
    <form method="post" noValidate onSubmit={signIn} className="space-y-5">
      {notice ? (
        <p role="status" className="border-l-4 border-volt pl-4 text-bone/85">
          {notice}
        </p>
      ) : null}
      <div>
        <label htmlFor={`${id}-code`} className="font-semibold">
          {PANEL_LOGIN.codeLabel}
        </label>
        <input
          id={`${id}-code`}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={9}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-error`}
          className={`${inputClass} tracking-[0.4em]`}
        />
      </div>
      <div>
        <label htmlFor={`${id}-pin`} className="font-semibold">
          {PANEL_LOGIN.pinLabel}
        </label>
        <input
          id={`${id}-pin`}
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          maxLength={12}
          required
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-pin-hint ${id}-error`}
          className={inputClass}
        />
        <p id={`${id}-pin-hint`} className="mt-2 text-sm text-bone/70">
          {PANEL_LOGIN.pinHint}
        </p>
      </div>
      {errorLine}
      <button
        type="submit"
        disabled={busy || !hydrated || !code.trim() || !pin}
        aria-busy={busy}
        className={`w-full ${buttonPrimary}`}
      >
        {busy ? PANEL_LOGIN.submitting : PANEL_LOGIN.submit}
      </button>
      <p className="text-sm text-bone/70">{PANEL_LOGIN.sessionNote}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <button
          type="button"
          disabled={busy}
          onClick={() => void requestCode()}
          className="underline underline-offset-4 hover:text-volt"
        >
          {PANEL_LOGIN.resend}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setStep("email");
            setCode("");
            setPin("");
            setError(null);
            setNotice(null);
          }}
          className="underline underline-offset-4 hover:text-volt"
        >
          {PANEL_LOGIN.changeEmail}
        </button>
      </div>
    </form>
  );
}
