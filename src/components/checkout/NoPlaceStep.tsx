"use client";

import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { NO_PLACE_STEP } from "@/content/places";

import { StepHeading } from "./StepHeading";

type Props = {
  /** "HM RUN · Suscripción mensual". */
  choice: string;
  busy: boolean;
  error: string | null;
  onJoin: () => void;
  onBack: () => void;
};

/** No hay lugares (Fase 17, DECISIONS A53): no se cobró ni se guardó nada. */
export function NoPlaceStep({ choice, busy, error, onJoin, onBack }: Props) {
  return (
    <div className="space-y-6">
      <StepHeading title={NO_PLACE_STEP.title} />
      <p className="text-bone/85">{NO_PLACE_STEP.lead}</p>
      <p className="text-bone/85">{NO_PLACE_STEP.question}</p>
      <div className="border-2 border-bone/25 p-4">
        <p className="text-sm text-bone/70">{NO_PLACE_STEP.choiceLabel}</p>
        <p className="mt-1 font-semibold">{choice}</p>
      </div>
      <p className="font-semibold">{NO_PLACE_STEP.notCharged}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={onJoin}
          className={`w-full sm:w-auto ${buttonPrimary}`}
        >
          {NO_PLACE_STEP.join}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onBack}
          className={`w-full sm:w-auto ${buttonSecondary}`}
        >
          {NO_PLACE_STEP.back}
        </button>
      </div>
      <p role="alert" className="min-h-6 font-semibold text-volt">
        {error ?? ""}
      </p>
    </div>
  );
}
