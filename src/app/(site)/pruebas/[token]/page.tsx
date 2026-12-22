import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Container } from "@/components/shared/Container";
import { InitialTestsFlow } from "@/components/tests/InitialTestsFlow";
import { TESTS_PAGE } from "@/content/initial-tests";
import { getInitialTestsView, type InitialTestsView } from "@/services/initial-tests.service";

/**
 * `GET /pruebas/[token]` (SDD §7.10, DECISIONS A47): el formulario de pruebas iniciales del cliente.
 * Abrirlo no guarda nada. `noindex` y `no-referrer` aquí y en los encabezados de `next.config.ts`.
 */
export const metadata: Metadata = {
  title: TESTS_PAGE.metaTitle,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function InitialTestsPage({ params }: PageProps<"/pruebas/[token]">) {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
        <InitialTests params={params} />
      </Suspense>
    </Container>
  );
}

async function InitialTests({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  let view: InitialTestsView;
  try {
    view = await getInitialTestsView(token);
  } catch (error) {
    console.error(
      "[initial-tests.page] No se pudo leer el enlace:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <Message title={TESTS_PAGE.title} text={TESTS_PAGE.unavailable} />;
  }
  if (view.state !== "found") {
    return <Message title={TESTS_PAGE.invalidTitle} text={TESTS_PAGE.invalid} />;
  }
  return <InitialTestsFlow token={token} initial={view.form} />;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-5xl sm:text-6xl">{title}</h1>
      <p className="text-bone/85">{text}</p>
    </div>
  );
}
