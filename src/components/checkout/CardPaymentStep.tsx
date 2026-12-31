"use client";

import {
  loadStripe,
  type Stripe,
  type StripeCheckoutForm,
  type StripeCheckoutFormSdkOptions,
  type StripeCheckoutSession,
} from "@stripe/stripe-js";
import { useEffect, useRef, useState } from "react";

import { CARD_STEP } from "@/content/checkout";
import { formatPrice } from "@/utils/format";

import type { CheckoutCreated } from "./api";
import { StepHeading } from "./StepHeading";

/** Stripe.js se carga una sola vez por clave publicable, siempre desde js.stripe.com (PCI). */
const stripeByKey = new Map<string, Promise<Stripe | null>>();
function getStripeJs(publishableKey: string): Promise<Stripe | null> {
  let promise = stripeByKey.get(publishableKey);
  if (!promise) {
    promise = loadStripe(publishableKey);
    stripeByKey.set(publishableKey, promise);
  }
  return promise;
}

/**
 * Apariencia del formulario (Checkout Studio, DECISIONS A29), ajustada a la marca: fondo negro,
 * texto off-white y Volt Orange para la acción principal.
 */
export const CHECKOUT_APPEARANCE: NonNullable<StripeCheckoutFormSdkOptions["appearance"]> = {
  theme: "night",
  labels: "auto",
  inputs: "spaced",
  variables: {
    borderRadius: "4px",
    colorBackground: "#111111",
    colorDanger: "#ff5c5c",
    colorPrimary: "#FF6A00",
    colorSuccess: "#00c853",
    colorText: "#F5F3EE",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizeBase: "16px",
    spacingUnit: "4px",
  },
};

const CHECKOUT_FONTS: StripeCheckoutFormSdkOptions["fonts"] = [
  { cssSrc: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" },
];

type Props = {
  checkout: CheckoutCreated;
  /** Regresa a elegir la forma de pago. La sesión sigue abierta y se reutiliza si vuelve. */
  onBack: () => void;
  /**
   * Se aplicó un cupón que deja la suscripción en $0 solo por un tiempo: pide el formulario con tarjeta
   * (DECISIONS A54). Responde `false` si no se pudo y se sigue con el actual.
   */
  onLimitedCoupon?: (couponCode: string) => Promise<boolean>;
};

type LoadState = "loading" | "ready" | "error";

/** Descuento que Stripe aplicó en el formulario, en centavos (Fase 7B, DECISIONS A34). */
export type AppliedDiscountSummary = {
  discountMinor: number;
  totalMinor: number;
  promotionCode: string | null;
  duration: "forever" | "repeating" | "once";
  months: number | null;
};

/** Lee el descuento de la sesión del formulario de Stripe, o `null` si no hay código aplicado. */
export function discountSummary(session: StripeCheckoutSession): AppliedDiscountSummary | null {
  const discountMinor = session.total?.discount?.minorUnitsAmount ?? 0;
  if (discountMinor <= 0) return null;
  const first = session.discountAmounts?.[0];
  const recurring = first?.recurring ?? null;
  return {
    discountMinor,
    totalMinor: session.total.total.minorUnitsAmount,
    promotionCode: first?.promotionCode ?? null,
    duration: recurring?.type ?? "once",
    months: recurring?.type === "repeating" ? recurring.durationInMonths : null,
  };
}

function cardNote(duration: AppliedDiscountSummary["duration"], cardRequired = false) {
  if (duration === "forever") return "forever";
  return cardRequired ? "required" : "limited";
}

/** Centavos → texto decimal exacto, sin pasar por `float` (CLAUDE.md). */
function fromMinor(minor: number): `${number}` {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}` as `${number}`;
}

/**
 * Paso 4 con tarjeta: formulario de pago de Stripe incrustado en la landing (`ui_mode: form`,
 * RF-07, RF-08, DECISIONS A27, A29, A31), para el pago único o el primer mes de la suscripción. La tarjeta la captura Stripe en su propio iframe (RN-10). Al pagar,
 * el formulario lleva al cliente a `/pago/exito`; el servicio se activa solo con el webhook.
 */
export function CardPaymentStep({ checkout, onBack, onLimitedCoupon }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [discount, setDiscount] = useState<AppliedDiscountSummary | null>(null);
  const [updating, setUpdating] = useState(false);
  const checkedCoupon = useRef<string | null>(null);
  const { clientSecret, publishableKey, returnUrl } = checkout;
  const subscription = checkout.mode === "subscription";

  // Cupón de $0 que termina, en un formulario que no pediría la tarjeta.
  const limitedCoupon =
    subscription &&
    !checkout.cardRequired &&
    discount?.totalMinor === 0 &&
    discount.duration !== "forever"
      ? discount.promotionCode
      : null;
  useEffect(() => {
    if (!limitedCoupon) {
      checkedCoupon.current = null;
      return;
    }
    if (!onLimitedCoupon || checkedCoupon.current === limitedCoupon) return;
    checkedCoupon.current = limitedCoupon;
    setUpdating(true);
    // Si se cambia de formulario, este componente se desmonta.
    onLimitedCoupon(limitedCoupon).then((replaced) => {
      if (!replaced) setUpdating(false);
    });
  }, [limitedCoupon, onLimitedCoupon]);

  useEffect(() => {
    let cancelled = false;
    let form: StripeCheckoutForm | null = null;
    const fail = () => {
      if (!cancelled) setState("error");
    };

    async function mount() {
      const stripe = await getStripeJs(publishableKey);
      if (cancelled) return;
      if (!stripe || !containerRef.current) return fail();

      const sdk = stripe.initCheckoutFormSdk({
        clientSecret,
        appearance: CHECKOUT_APPEARANCE,
        fonts: CHECKOUT_FONTS,
      });
      // Cuando el cliente aplica o quita un código en el formulario, Stripe avisa con el total nuevo.
      sdk.on("change", (session) => {
        if (!cancelled) setDiscount(discountSummary(session));
      });
      form = sdk.createForm({ layout: "expanded" });
      form.on("ready", () => {
        if (!cancelled) setState("ready");
      });
      form.on("loaderror", fail);
      form.mount(containerRef.current);

      const loaded = await sdk.loadActions();
      if (cancelled) return;
      if (loaded.type !== "success") return fail();
      const { actions } = loaded;
      form.on("confirm", async (event) => {
        setError(null);
        // Con éxito, Stripe lleva al cliente a `returnUrl`; si falla (tarjeta rechazada), se queda.
        const result = await actions.confirm({ formConfirmEvent: event, returnUrl });
        if (!cancelled && result.type === "error") {
          setError(result.error.message || CARD_STEP.confirmError);
        }
      });
    }

    mount().catch(fail);
    return () => {
      cancelled = true;
      form?.destroy();
    };
  }, [clientSecret, publishableKey, returnUrl]);

  return (
    <div className="space-y-6">
      <StepHeading title={subscription ? CARD_STEP.subscriptionTitle : CARD_STEP.title} />
      <p className="text-bone/85">{CARD_STEP.lead}</p>

      <div className="space-y-2 border-2 border-bone/25 p-4">
        <p className="font-display text-2xl font-bold uppercase">{checkout.program.name}</p>
        <p className="text-bone/85">
          {formatPrice(checkout.amount, checkout.currency)}
          {subscription ? ` ${CARD_STEP.perMonth}` : ""} · {CARD_STEP.referenceLabel}{" "}
          <span className="font-mono font-semibold">{checkout.reference}</span>
        </p>
        {discount ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 pt-2 text-bone/85">
            <dt>{CARD_STEP.discountLabel(discount.promotionCode)}</dt>
            <dd className="font-semibold">
              −{formatPrice(fromMinor(discount.discountMinor), checkout.currency)}
            </dd>
            <dt>{CARD_STEP.todayLabel}</dt>
            <dd className="font-semibold text-volt">
              {discount.totalMinor === 0
                ? CARD_STEP.courtesy
                : formatPrice(fromMinor(discount.totalMinor), checkout.currency)}
            </dd>
          </dl>
        ) : null}
        {subscription && discount ? (
          <p className="text-sm text-bone/70">
            {discount.duration === "repeating" && discount.months
              ? CARD_STEP.discountDuration.repeating(discount.months)
              : CARD_STEP.discountDuration[discount.duration === "forever" ? "forever" : "once"]}
            {discount.totalMinor === 0
              ? ` ${CARD_STEP.courtesyCardNote[cardNote(discount.duration, checkout.cardRequired)]}`
              : ""}
          </p>
        ) : null}
        {subscription ? <p className="text-sm text-bone/70">{CARD_STEP.subscriptionNote}</p> : null}
      </div>

      {state === "loading" ? (
        <p role="status" className="text-bone/70">
          {CARD_STEP.loading}
        </p>
      ) : null}
      {state === "error" ? (
        <p role="alert" className="font-semibold text-volt">
          {CARD_STEP.loadError}
        </p>
      ) : null}
      {updating ? (
        <p role="status" className="text-bone/70">
          {CARD_STEP.updating}
        </p>
      ) : null}
      <div
        ref={containerRef}
        inert={updating}
        className={`min-h-24 ${updating ? "opacity-40" : ""}`}
        data-testid="stripe-checkout-form"
      />
      <p role="alert" className="min-h-6 font-semibold text-volt">
        {error ?? ""}
      </p>

      <button
        type="button"
        onClick={onBack}
        className="text-sm font-semibold text-bone/70 underline underline-offset-4 hover:text-volt"
      >
        {CARD_STEP.back}
      </button>
    </div>
  );
}
