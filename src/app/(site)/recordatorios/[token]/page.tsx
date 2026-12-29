import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { RenewalOptOut } from "@/components/renewal/RenewalOptOut";
import { Container } from "@/components/shared/Container";
import { RENEWAL_OPT_OUT_PAGE } from "@/content/renewal";
import { getRenewalOptOutView, type RenewalOptOutView } from "@/services/renewal-reminder.service";

/**
 * `GET /recordatorios/[token]` (SDD §7.11, DECISIONS A51): dejar de recibir los recordatorios de
 * renovación. Abrirlo no cambia nada: se confirma con un botón. `noindex` y `no-referrer` aquí y en los
 * encabezados de `next.config.ts`.
 */
export const metadata: Metadata = {
  title: RENEWAL_OPT_OUT_PAGE.metaTitle,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function RenewalOptOutPage({ params }: PageProps<"/recordatorios/[token]">) {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
        <OptOut params={params} />
      </Suspense>
    </Container>
  );
}

async function OptOut({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  let view: RenewalOptOutView;
  try {
    view = await getRenewalOptOutView(token);
  } catch (error) {
    console.error(
      "[renewal.page] No se pudo leer el enlace:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <Message title={RENEWAL_OPT_OUT_PAGE.title} text={RENEWAL_OPT_OUT_PAGE.unavailable} />;
  }
  if (view.state !== "found") {
    return (
      <Message title={RENEWAL_OPT_OUT_PAGE.invalidTitle} text={RENEWAL_OPT_OUT_PAGE.invalid} />
    );
  }
  return <RenewalOptOut token={token} optedOut={view.optedOut} />;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-5xl sm:text-6xl">{title}</h1>
      <p className="text-bone/85">{text}</p>
    </div>
  );
}
