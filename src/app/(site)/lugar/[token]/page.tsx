import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ApplicationFlow } from "@/components/checkout/ApplicationFlow";
import { Container } from "@/components/shared/Container";
import { buttonPrimary } from "@/components/shared/styles";
import { applicationHref } from "@/content/landing";
import { OFFER_PAGE } from "@/content/places";
import { getPhoneCountryOptions } from "@/lib/phone";
import { getOfferView, type OfferView } from "@/services/waitlist.service";
import { formatDeadline } from "@/utils/format";

import { getCachedLandingPrograms } from "../../landing-programs";

/**
 * `GET /lugar/[token]` (Fase 17, SDD §7.12, DECISIONS A53): el lugar apartado de quien estaba en la lista
 * de espera. Abrirlo no cambia nada; para pagar se le manda un código a su correo.
 */
export const metadata: Metadata = {
  title: OFFER_PAGE.metaTitle,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function OfferPage({ params }: PageProps<"/lugar/[token]">) {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
        <Offer params={params} />
      </Suspense>
    </Container>
  );
}

async function Offer({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  let view: OfferView | null;
  try {
    view = await getOfferView(token);
  } catch (error) {
    console.error(
      "[waitlist.page] No se pudo leer el enlace:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="text-bone/85">{OFFER_PAGE.loadError}</p>;
  }
  if (!view) {
    return (
      <div className="space-y-6">
        <h1 className="text-5xl sm:text-6xl">{OFFER_PAGE.unavailableTitle}</h1>
        <p className="text-bone/85">{OFFER_PAGE.unavailable}</p>
        <Link href={applicationHref()} className={buttonPrimary}>
          {OFFER_PAGE.signUp}
        </Link>
      </div>
    );
  }
  const programs = await getCachedLandingPrograms();
  const { expiresAt, ...offer } = view;
  return (
    <>
      <h1 className="sr-only">{OFFER_PAGE.metaTitle}</h1>
      <ApplicationFlow
        programs={programs.map(({ slug, name, monthlyPrice, subscriptionPrice, currency }) => ({
          slug,
          name,
          monthlyPrice,
          subscriptionPrice,
          currency,
        }))}
        countries={getPhoneCountryOptions()}
        offer={{ ...offer, token, until: formatDeadline(expiresAt) }}
      />
    </>
  );
}
