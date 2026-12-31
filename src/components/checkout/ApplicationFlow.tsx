"use client";

import { useCallback, useState } from "react";

import { FLOW_ERRORS, PAYMENT_STEP, PAYMENT_TYPE_LABELS } from "@/content/checkout";
import { isProgramSlug, type ProgramSlug } from "@/content/programs";
import { ApplicationForm, type ApplicationFormValues } from "@/components/forms/ApplicationForm";
import type { PhoneCountryOption } from "@/lib/phone";
import { OFFER_PAGE, WAITLIST_PAYMENT_LABELS } from "@/content/places";
import type {
  CheckoutRequestBody,
  SavedTransferRequestBody,
  TransferRequestBody,
  WaitlistJoinBody,
} from "@/lib/validations";
import type { ProgramOption } from "@/types/program";
import { navigation } from "@/utils/navigation";

import {
  isPendingSummary,
  postJson,
  type ApiFailure,
  type ApiResult,
  type CheckoutCreated,
  type PendingSummary,
  type TransferCreated,
  type WaitlistJoined,
} from "./api";
import { CardPaymentStep } from "./CardPaymentStep";
import { NoPlaceStep } from "./NoPlaceStep";
import { FriendSteps, OfferStep, type PlaceOffer } from "./OfferStep";
import { PaymentMethodStep, type PaymentMethodId } from "./PaymentMethodStep";
import { PendingChoiceStep } from "./PendingChoiceStep";
import { SubscriptionActiveStep } from "./SubscriptionActiveStep";
import { TransferPendingStep } from "./TransferPendingStep";
import { VerifyCodeStep } from "./VerifyCodeStep";
import { WaitingStep } from "./WaitingStep";

type Step =
  | { name: "form" }
  | { name: "offer" }
  | { name: "verify"; notice: string | null }
  | { name: "payment" }
  | { name: "pendingChoice"; pending: PendingSummary; method: PaymentMethodId }
  | { name: "pending"; transfer: TransferCreated }
  | { name: "card"; checkout: CheckoutCreated }
  | { name: "subscriptionActive" }
  | { name: "noPlace" }
  | { name: "waiting"; joined: WaitlistJoined };

type Props = {
  programs: readonly ProgramOption[];
  countries: readonly PhoneCountryOption[];
  preselectedProgram?: ProgramSlug;
  /**
   * Lugar apartado de la lista de espera (`/lugar/[token]`, Fase 17): empieza en ese paso en lugar del
   * formulario, y el servidor usa los datos que el cliente ya había dado.
   */
  offer?: PlaceOffer;
};

function isPaymentMethodId(value: string): value is PaymentMethodId {
  return PAYMENT_STEP.methods.some((m) => m.id === value);
}

function failureMessage(result: ApiFailure): string {
  if (result.status === 0) return FLOW_ERRORS.network;
  return result.message || FLOW_ERRORS.generic;
}

/**
 * Flujo de contratación (SDD §8.1, §8.2, §8.4, DECISIONS A4):
 * formulario → código de verificación → método de pago → transferencia pendiente, o el formulario
 * de Stripe incrustado para el pago con tarjeta (el pago lo confirma solo el webhook, nunca esta
 * página). Si no hay lugares, el servidor no guarda nada y se ofrece la lista de espera (Fase 17,
 * DECISIONS A53).
 *
 * Los datos del formulario se quedan en el navegador hasta crear la contratación; el servidor los
 * vuelve a validar y toma el correo de la sesión de verificación, no del body.
 */
export function ApplicationFlow({ programs, countries, preselectedProgram, offer }: Props) {
  const firstStep: Step = { name: offer ? "offer" : "form" };
  const [step, setStep] = useState<Step>(firstStep);
  const [method, setMethod] = useState<PaymentMethodId | undefined>(
    offer?.friend ? "subscription" : offer?.paymentType,
  );
  const [values, setValues] = useState<ApplicationFormValues | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestCode = (email: string): Promise<ApiResult<unknown>> =>
    offer
      ? postJson("/api/waitlist/continue", { token: offer.token })
      : postJson("/api/verification/request", { email });

  /** "Continuar con mi pago": el servidor manda el código al correo de quien tiene el lugar. */
  async function onOfferContinue(current: PlaceOffer) {
    setBusy(true);
    setError(null);
    const result = await postJson<{ email: string }>("/api/waitlist/continue", {
      token: current.token,
    });
    setBusy(false);
    if (!result.ok) {
      setError(failureMessage(result));
      return;
    }
    setValues({
      fullName: "",
      email: result.data.email,
      whatsappCountry: "MX",
      whatsapp: "",
      program: isProgramSlug(current.programSlug) ? current.programSlug : "",
      privacyAccepted: true,
    });
    setStep({ name: "verify", notice: null });
  }

  async function onFormSubmit(next: ApplicationFormValues) {
    setValues(next);
    setBusy(true);
    setError(null);
    const result = await requestCode(next.email);
    setBusy(false);
    if (!result.ok) {
      setError(failureMessage(result));
      return;
    }
    setStep({ name: "verify", notice: null });
  }

  /** Al terminar: formulario vacío y regreso al inicio de la página. */
  function finish() {
    if (offer) {
      navigation.assign("/");
      return;
    }
    setValues(undefined);
    setError(null);
    setStep({ name: "form" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function backToForm() {
    setError(null);
    setStep(firstStep);
  }

  function backToPayment() {
    setError(null);
    setStep({ name: "payment" });
  }

  /** La sesión de 30 minutos venció: se pide otro código y se vuelve a verificar. */
  async function verifyAgain(email: string) {
    const resent = await requestCode(email);
    setBusy(false);
    if (resent.ok) setStep({ name: "verify", notice: FLOW_ERRORS.sessionExpired });
    else setError(failureMessage(resent));
  }

  /** "Unirme a la lista". Repetirlo guarda la elección nueva y conserva el lugar en la fila. */
  async function onJoinWaitlist(chosen: PaymentMethodId) {
    if (!values || values.program === "") return;
    setBusy(true);
    setError(null);
    const body: WaitlistJoinBody = {
      fullName: values.fullName,
      whatsapp: { country: values.whatsappCountry, number: values.whatsapp },
      program: values.program,
      privacyAccepted: values.privacyAccepted as true,
      paymentType: chosen,
    };
    const result = await postJson<WaitlistJoined>("/api/waitlist", body);
    if (!result.ok && result.error === "verification_required") {
      await verifyAgain(values.email);
      return;
    }
    setBusy(false);
    if (result.ok) {
      setStep({ name: "waiting", joined: result.data });
      return;
    }
    // Se liberó un lugar para él mientras decidía: regresa a pagar.
    if (result.error === "already_has_place") setStep({ name: "payment" });
    setError(failureMessage(result));
  }

  /** Datos de la contratación para el servidor: los del formulario, o los guardados con un lugar apartado. */
  const contractBody = useCallback(
    (choice: {
      program: ProgramSlug;
      pendingAction?: "continue" | "change";
    }): TransferRequestBody | SavedTransferRequestBody | null => {
      if (!values) return null;
      if (offer) return { ...choice, savedData: true };
      return {
        ...choice,
        fullName: values.fullName,
        whatsapp: { country: values.whatsappCountry, number: values.whatsapp },
        privacyAccepted: values.privacyAccepted as true,
      };
    },
    [offer, values],
  );

  /** Cambia al formulario que pide tarjeta, por un cupón de $0 que termina (DECISIONS A54). */
  const cardProgram = step.name === "card" ? step.checkout.program.slug : null;
  const onLimitedCoupon = useCallback(
    async (couponCode: string): Promise<boolean> => {
      if (!cardProgram || !isProgramSlug(cardProgram)) return false;
      const base = contractBody({ program: cardProgram });
      if (!base) return false;
      const body = { ...base, mode: "subscription", couponCode };
      const result = await postJson<CheckoutCreated>("/api/checkout", body);
      if (!result.ok || !result.data.cardRequired) return false;
      // Si mientras tanto regresó a elegir otra forma de pago, se queda ahí.
      setStep((current) =>
        current.name === "card" ? { name: "card", checkout: result.data } : current,
      );
      return true;
    },
    [cardProgram, contractBody],
  );

  /**
   * Crea la contratación con `method` y el programa del formulario, o con `program` si se indica
   * (al continuar con un pendiente, se pide lo que tiene el pendiente, DECISIONS A20).
   */
  async function onConfirmPayment(
    method: PaymentMethodId,
    pendingAction?: "continue" | "change",
    program?: ProgramSlug,
  ) {
    if (!values || values.program === "") return;
    setMethod(method);
    setBusy(true);
    setError(null);
    const base = contractBody({
      program: program ?? values.program,
      ...(pendingAction ? { pendingAction } : {}),
    });
    let result: ApiResult<TransferCreated | CheckoutCreated>;
    if (method === "transfer") {
      result = await postJson<TransferCreated>("/api/transfers", base);
      if (result.ok) {
        setBusy(false);
        setStep({ name: "pending", transfer: result.data as TransferCreated });
        return;
      }
    } else {
      const mode: CheckoutRequestBody["mode"] =
        method === "subscription" ? "subscription" : "payment";
      const body = { ...base, mode };
      result = await postJson<CheckoutCreated>("/api/checkout", body);
      if (result.ok) {
        setBusy(false);
        setStep({ name: "card", checkout: result.data as CheckoutCreated });
        return;
      }
    }
    if (result.error === "pending_contract_exists" && isPendingSummary(result.body?.pending)) {
      // Ya tiene un registro pendiente de otro programa o modalidad: se le pregunta (A20).
      setBusy(false);
      setStep({ name: "pendingChoice", pending: result.body.pending, method });
      return;
    }
    if (result.error === "subscription_active") {
      // Con suscripción activa se administra en el portal (SDD §7.3 regla 2, DECISIONS A33).
      setBusy(false);
      setStep({ name: "subscriptionActive" });
      return;
    }
    if (result.error === "verification_required") {
      await verifyAgain(values.email);
      return;
    }
    if (result.error === "no_place") {
      if (offer) {
        // Sus 48 horas terminaron con la página abierta.
        setBusy(false);
        setError(OFFER_PAGE.unavailable);
        return;
      }
      const waiting = result.body?.waiting as
        { programSlug?: unknown; paymentType?: unknown } | null | undefined;
      if (waiting?.programSlug === values.program && waiting.paymentType === method) {
        // Ya estaba en la lista con esta misma elección: no hay nada que preguntarle.
        await onJoinWaitlist(method);
        return;
      }
      setBusy(false);
      setStep({ name: "noPlace" });
      return;
    }
    setBusy(false);
    setError(failureMessage(result));
  }

  switch (step.name) {
    case "offer":
      return offer ? (
        <OfferStep
          offer={offer}
          busy={busy}
          error={error}
          onContinue={() => onOfferContinue(offer)}
        />
      ) : null;
    case "form":
      return (
        <ApplicationForm
          programs={programs}
          countries={countries}
          preselectedProgram={preselectedProgram}
          initialValues={values}
          onSubmit={onFormSubmit}
          busy={busy}
          serverError={error}
        />
      );
    case "verify":
      return (
        <VerifyCodeStep
          email={values?.email ?? ""}
          notice={step.notice}
          onVerified={() => {
            setError(null);
            setStep({ name: "payment" });
          }}
          onBack={backToForm}
          backLabel={offer ? OFFER_PAGE.back : undefined}
          onResend={() => requestCode(values?.email ?? "")}
        />
      );
    case "payment": {
      const program = programs.find((p) => p.slug === values?.program);
      if (!program) return null;
      return (
        <PaymentMethodStep
          program={program}
          initialMethod={method}
          note={offer?.friend ? <FriendSteps /> : null}
          backLabel={offer ? OFFER_PAGE.back : undefined}
          busy={busy}
          error={error}
          onConfirm={(method) => onConfirmPayment(method)}
          onBack={backToForm}
        />
      );
    }
    case "pendingChoice": {
      const program = programs.find((p) => p.slug === values?.program);
      return (
        <PendingChoiceStep
          pending={step.pending}
          requested={`${program?.name ?? ""} · ${PAYMENT_TYPE_LABELS[step.method]}`}
          busy={busy}
          error={error}
          onChoose={(action) => {
            if (action === "change") {
              onConfirmPayment(step.method, "change");
              return;
            }
            // Continuar: se pide la modalidad y el programa del pendiente, no lo que eligió ahora.
            const { paymentType, programSlug } = step.pending;
            onConfirmPayment(
              isPaymentMethodId(paymentType) ? paymentType : step.method,
              "continue",
              isProgramSlug(programSlug) ? programSlug : undefined,
            );
          }}
          onBack={backToPayment}
        />
      );
    }
    case "pending":
      return <TransferPendingStep transfer={step.transfer} onDone={finish} />;
    case "noPlace": {
      const program = programs.find((p) => p.slug === values?.program);
      const chosen = method ?? "transfer";
      return (
        <NoPlaceStep
          choice={`${program?.name ?? ""} · ${WAITLIST_PAYMENT_LABELS[chosen]}`}
          busy={busy}
          error={error}
          onJoin={() => onJoinWaitlist(chosen)}
          onBack={backToPayment}
        />
      );
    }
    case "waiting":
      return <WaitingStep joined={step.joined} onDone={finish} />;
    case "subscriptionActive":
      return <SubscriptionActiveStep onBack={backToPayment} />;
    case "card":
      return (
        <CardPaymentStep
          key={step.checkout.clientSecret}
          checkout={step.checkout}
          onBack={backToPayment}
          onLimitedCoupon={onLimitedCoupon}
        />
      );
  }
}
