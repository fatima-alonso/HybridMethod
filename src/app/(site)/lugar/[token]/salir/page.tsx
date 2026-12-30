import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { DeclineOffer } from "@/components/checkout/DeclineOffer";
import { Container } from "@/components/shared/Container";
import { buttonPrimary } from "@/components/shared/styles";
import { applicationHref } from "@/content/landing";
import { DECLINE_PAGE, OFFER_PAGE } from "@/content/places";
import { getOfferView, type OfferView } from "@/services/waitlist.service";

/**
 * `GET /lugar/[token]/salir` (Fase 17, SDD §7.12, DECISIONS A53): "Ya no me interesa". Abrirlo no cambia
 * nada, tampoco si lo abre un escáner de correo: se confirma con un botón.
 */
export const metadata: Metadata = {
  title: DECLINE_PAGE.metaTitle,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function DeclineOfferPage({ params }: PageProps<"/lugar/[token]/salir">) {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
        <Decline params={params} />
      </Suspense>
    </Container>
  );
}

async function Decline({ params }: { params: Promise<{ token: string }> }) {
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
  if (view) return <DeclineOffer token={token} />;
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
