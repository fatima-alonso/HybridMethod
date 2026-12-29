"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";

import { postJson, type ApiFailure } from "@/components/checkout/api";
import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import { PANEL_EDIT, PANEL_EMAIL_CHANGE } from "@/content/panel";
import type { CountryCode, PhoneCountryOption } from "@/lib/phone";
import {
  panelCustomerUpdateSchema,
  panelEmailChangeConfirmSchema,
  panelEmailChangeRequestSchema,
} from "@/lib/validations";
import { panelLoginPath } from "@/utils/panel-links";

const linkButton = "underline underline-offset-4 hover:text-volt disabled:opacity-60";

type FieldErrors = Record<string, string>;

/** El primer error de cada campo, con el mismo esquema que vuelve a aplicar el servidor. */
function errorsByField(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const errors: FieldErrors = {};
  for (const issue of issues) errors[String(issue.path[0])] ??= issue.message;
  return errors;
}

/**
 * Editar los datos de contacto en la ficha (Fase 15, DECISIONS B25, A50): el nombre y el WhatsApp con
 * la sesión; el correo, con un código enviado al correo nuevo y el PIN.
 */
export function EditCustomer({
  customerId,
  fullName,
  whatsapp,
  countries,
}: {
  customerId: string;
  fullName: string;
  whatsapp: { country: CountryCode; number: string };
  countries: readonly PhoneCountryOption[];
}) {
  const [mode, setMode] = useState<"idle" | "contact" | "email">("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const hydrated = useHydrated();
  const router = useRouter();

  function open(next: "contact" | "email") {
    setNotice(null);
    setMode(next);
  }
  function done(message: string) {
    setNotice(message);
    setMode("idle");
    router.refresh();
  }

  if (mode === "contact") {
    return (
      <ContactForm
        customerId={customerId}
        initial={{ fullName, ...whatsapp }}
        countries={countries}
        onCancel={() => setMode("idle")}
        onSaved={() => done(PANEL_EDIT.saved)}
      />
    );
  }
  if (mode === "email") {
    return (
      <EmailForm
        customerId={customerId}
        onCancel={() => setMode("idle")}
        onChanged={(email) => done(PANEL_EMAIL_CHANGE.changed(email))}
      />
    );
  }
  return (
    <div className="space-y-3">
      <p role="status" className="font-semibold break-words text-volt">
        {notice}
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => open("contact")}
          className={linkButton}
        >
          {PANEL_EDIT.open}
        </button>
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => open("email")}
          className={linkButton}
        >
          {PANEL_EMAIL_CHANGE.open}
        </button>
      </div>
    </div>
  );
}

/** Envío con aviso de ocupado y de error; sin sesión, lleva a Entrar y de ahí a la misma ficha. */
function useRequest(customerId: string, networkError: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function send<T>(path: string, body: object): Promise<T | null> {
    setBusy(true);
    setError(null);
    const result = await postJson<T>(`/api/panel/customers/${path}`, body);
    setBusy(false);
    if (result.ok) return result.data;
    if (result.status === 401) {
      router.replace(panelLoginPath({ customerId }));
      return null;
    }
    setError(failureMessage(result, networkError));
    return null;
  }
  return { busy, error, clearError: () => setError(null), send };
}

function failureMessage(result: ApiFailure, networkError: string): string {
  return result.status === 0 ? networkError : result.message || PANEL_EDIT.genericError;
}

function ContactForm({
  customerId,
  initial,
  countries,
  onCancel,
  onSaved,
}: {
  customerId: string;
  initial: { fullName: string; country: CountryCode; number: string };
  countries: readonly PhoneCountryOption[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<{ fullName: string; country: string; number: string }>(
    initial,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const request = useRequest(customerId, PANEL_EDIT.networkError);
  const id = useId();

  function update(field: keyof typeof values, value: string) {
    setValues({ ...values, [field]: value });
    setErrors({});
    request.clearError();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.busy) return;
    const body = {
      customerId,
      fullName: values.fullName,
      whatsapp: { country: values.country, number: values.number },
    };
    const parsed = panelCustomerUpdateSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(errorsByField(parsed.error.issues));
      return;
    }
    if (await request.send("update", body)) onSaved();
  }

  return (
    <EditForm label={PANEL_EDIT.open} onSubmit={onSubmit}>
      <Field
        id={`${id}-name`}
        label={PANEL_EDIT.nameLabel}
        error={errors.fullName}
        name="fullName"
        type="text"
        autoComplete="off"
        autoFocus
        value={values.fullName}
        onChange={(event) => update("fullName", event.target.value)}
      />
      <Field
        id={`${id}-whatsapp`}
        label={PANEL_EDIT.whatsappLabel}
        error={errors.whatsapp}
        name="whatsapp"
        type="tel"
        autoComplete="off"
        value={values.number}
        onChange={(event) => update("number", event.target.value)}
        before={
          <select
            name="whatsappCountry"
            aria-label={PANEL_EDIT.countryLabel}
            value={values.country}
            onChange={(event) => update("country", event.target.value)}
            className="mt-2 w-32 shrink-0 border-2 border-bone/25 bg-ink px-2 py-3 text-base text-bone focus:border-volt focus:outline-none sm:w-60"
          >
            {countries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.label}
              </option>
            ))}
          </select>
        }
      />
      <Footer
        error={request.error}
        busy={request.busy}
        label={PANEL_EDIT.submit}
        busyLabel={PANEL_EDIT.submitting}
        onCancel={onCancel}
      />
    </EditForm>
  );
}

function EmailForm({
  customerId,
  onCancel,
  onChanged,
}: {
  customerId: string;
  onCancel: () => void;
  onChanged: (email: string) => void;
}) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const request = useRequest(customerId, PANEL_EMAIL_CHANGE.networkError);
  const id = useId();

  function reset() {
    setErrors({});
    request.clearError();
  }

  /** El correo nuevo ya normalizado, o `null` (y el error en su campo) si no es válido. */
  function validEmail(): string | null {
    reset();
    const parsed = panelEmailChangeRequestSchema.safeParse({ customerId, email });
    if (parsed.success) return parsed.data.email;
    setErrors(errorsByField(parsed.error.issues));
    return null;
  }

  async function sendCode() {
    if (request.busy) return;
    const to = validEmail();
    if (!to) return;
    if (!(await request.send("email/request", { customerId, email: to }))) return;
    setEmail(to);
    setCode("");
    setSent(true);
    setStep("code");
  }

  /** Si la página se recargó al ir a WhatsApp por el código, no hace falta mandar otro. */
  function enterCode() {
    const to = validEmail();
    if (!to) return;
    setEmail(to);
    setSent(false);
    setStep("code");
  }

  async function change() {
    if (request.busy) return;
    reset();
    const parsed = panelEmailChangeConfirmSchema.safeParse({ customerId, email, code, pin });
    if (!parsed.success) {
      setErrors(errorsByField(parsed.error.issues));
      return;
    }
    const changed = await request.send<{ email: string }>("email/confirm", parsed.data);
    setPin("");
    if (changed) onChanged(changed.email);
  }

  if (step === "email") {
    return (
      <EditForm
        key="email"
        label={PANEL_EMAIL_CHANGE.open}
        onSubmit={(event) => {
          event.preventDefault();
          void sendCode();
        }}
      >
        <p className="text-bone/85">{PANEL_EMAIL_CHANGE.intro}</p>
        <Field
          id={`${id}-email`}
          label={PANEL_EMAIL_CHANGE.emailLabel}
          error={errors.email}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoFocus
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            reset();
          }}
        />
        <Footer
          error={request.error}
          busy={request.busy}
          label={PANEL_EMAIL_CHANGE.sendCode}
          busyLabel={PANEL_EMAIL_CHANGE.sending}
          onCancel={onCancel}
        >
          <button type="button" disabled={request.busy} onClick={enterCode} className={linkButton}>
            {PANEL_EMAIL_CHANGE.haveCode}
          </button>
        </Footer>
      </EditForm>
    );
  }

  return (
    <EditForm
      key="code"
      label={PANEL_EMAIL_CHANGE.open}
      onSubmit={(event) => {
        event.preventDefault();
        void change();
      }}
    >
      <p role="status" className="font-semibold break-words">
        {sent ? PANEL_EMAIL_CHANGE.codeSent(email) : PANEL_EMAIL_CHANGE.codeFor(email)}
      </p>
      <Field
        id={`${id}-code`}
        label={PANEL_EMAIL_CHANGE.codeLabel}
        error={errors.code}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        maxLength={9}
        value={code}
        onChange={(event) => {
          setCode(event.target.value);
          reset();
        }}
      />
      <Field
        id={`${id}-pin`}
        label={PANEL_EMAIL_CHANGE.pinLabel}
        error={errors.pin}
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={12}
        value={pin}
        onChange={(event) => {
          setPin(event.target.value);
          reset();
        }}
      />
      <p className="text-sm text-bone/75">{PANEL_EMAIL_CHANGE.consequence}</p>
      <Footer
        error={request.error}
        busy={request.busy}
        label={PANEL_EMAIL_CHANGE.submit}
        busyLabel={PANEL_EMAIL_CHANGE.submitting}
        onCancel={onCancel}
      >
        <button
          type="button"
          disabled={request.busy}
          onClick={() => void sendCode()}
          className={linkButton}
        >
          {PANEL_EMAIL_CHANGE.resend}
        </button>
        <button
          type="button"
          disabled={request.busy}
          onClick={() => {
            reset();
            setCode("");
            setPin("");
            setStep("email");
          }}
          className={linkButton}
        >
          {PANEL_EMAIL_CHANGE.back}
        </button>
      </Footer>
    </EditForm>
  );
}

function EditForm({
  label,
  onSubmit,
  children,
}: {
  label: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <form
      method="post"
      noValidate
      onSubmit={onSubmit}
      aria-label={label}
      className="mt-5 max-w-xl space-y-5 border-l-4 border-volt bg-ink-soft p-5"
    >
      {children}
    </form>
  );
}

function Field({
  id,
  label,
  error,
  before,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  error: string | undefined;
  /** Control que va a la izquierda (el país del número). */
  before?: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <div className="flex gap-2">
        {before}
        <input
          id={id}
          {...input}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${inputClass} min-w-0`}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm font-semibold text-volt">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Footer({
  error,
  busy,
  label,
  busyLabel,
  onCancel,
  children,
}: {
  error: string | null;
  busy: boolean;
  label: string;
  busyLabel: string;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <p role="alert" className="text-sm font-semibold text-volt">
        {error ?? ""}
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className={`w-full sm:w-auto ${buttonPrimary}`}
        >
          {busy ? busyLabel : label}
        </button>
        {children}
        <button type="button" disabled={busy} onClick={onCancel} className={linkButton}>
          {PANEL_EDIT.cancel}
        </button>
      </div>
    </>
  );
}
