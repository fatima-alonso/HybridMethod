"use client";

import Link from "next/link";

import { buttonPrimary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { choiceInSentence, FRIEND_STEPS, OFFER_PAGE } from "@/content/places";

import type { PaymentMethodId } from "./PaymentMethodStep";
import { StepHeading } from "./StepHeading";

/** Lugar apartado de quien abre el enlace de su correo (Fase 17, DECISIONS A53). */
export type PlaceOffer = {
  token: string;
  firstName: string;
  programSlug: string;
  programName: string;
  paymentType: PaymentMethodId;
  friend: boolean;
  /** "30 de diciembre a las 10:00". */
  until: string;
};

type Props = {
  offer: PlaceOffer;
  busy: boolean;
  error: string | null;
  onContinue: () => void;
};

/** Primer paso de `/lugar/[token]`. Solo el botón manda el código; abrir la página no cambia nada. */
export function OfferStep({ offer, busy, error, onContinue }: Props) {
  const hydrated = useHydrated();
  return (
    <div className="space-y-6">
      <StepHeading title={OFFER_PAGE.title} />
      <p className="text-lg text-bone/85">{OFFER_PAGE.lead(offer.firstName)}</p>
      <p className="text-bone/85">
        {OFFER_PAGE.question}
        <strong className="text-bone">{offer.programName}</strong> y{" "}
        {choiceInSentence(offer.paymentType)}? {OFFER_PAGE.otherMethod}
      </p>
      <p className="font-semibold">{OFFER_PAGE.until(offer.until)}</p>
      {offer.friend ? <FriendSteps /> : null}
      <p className="text-sm text-bone/70">{OFFER_PAGE.verifyNote}</p>
      <button
        type="button"
        disabled={busy || !hydrated}
        aria-busy={busy}
        onClick={onContinue}
        className={`w-full sm:w-auto ${buttonPrimary}`}
      >
        {busy ? OFFER_PAGE.sending : OFFER_PAGE.continue}
      </button>
      <p role="alert" className="min-h-6 font-semibold text-volt">
        {error ?? ""}
      </p>
      <Link
        href={`/lugar/${offer.token}/salir`}
        prefetch={false}
        className="text-sm font-semibold text-bone/70 underline underline-offset-4 hover:text-volt"
      >
        {OFFER_PAGE.decline}
      </Link>
    </div>
  );
}

/** Cómo pagar $0 con el cupón que da Ferro. */
export function FriendSteps() {
  return (
    <div className="space-y-2 border-2 border-volt p-4">
      <p className="font-semibold">{FRIEND_STEPS.title}</p>
      <ol className="list-decimal space-y-1 pl-6 text-bone/85 marker:font-bold marker:text-volt">
        {FRIEND_STEPS.steps.map(({ before, strong, after }) => (
          <li key={strong}>
            {before}
            <strong className="text-bone">{strong}</strong>
            {after}
          </li>
        ))}
      </ol>
      <p className="text-sm text-bone/70">{FRIEND_STEPS.note}</p>
    </div>
  );
}
