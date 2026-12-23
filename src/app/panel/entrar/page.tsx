import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { PanelLoginForm } from "@/components/panel/PanelLoginForm";
import { Logo } from "@/components/shared/Logo";
import { PANEL_LOGIN, PANEL_META } from "@/content/panel";
import { pathAfterLogin } from "@/utils/panel-links";

import { PANEL_HOME_PATH, readPanelPageSession } from "../_lib/session";

export const metadata: Metadata = { title: PANEL_META.loginTitle };

/**
 * `GET /panel/entrar` (SDD §7.9): correo → código + PIN. Si ya hay una sesión válida, lleva a
 * Clientes. Con `?cliente=<id>` lleva a la ficha de ese cliente (botón del correo de compra,
 * DECISIONS A46) y con `?seccion=transferencias`, a Transferencias (Fase 14, A49).
 */
export default function PanelLoginPage({ searchParams }: PageProps<"/panel/entrar">) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12"
    >
      <Logo variant="horizontal" priority className="w-64" />
      <h1 className="mt-10 text-5xl">{PANEL_LOGIN.title}</h1>
      <div className="mt-8">
        <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
          <LoginGate searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginGate({ searchParams }: Pick<PageProps<"/panel/entrar">, "searchParams">) {
  await connection();
  const redirectTo = pathAfterLogin(await searchParams, PANEL_HOME_PATH);
  const session = await readPanelPageSession().catch(() => null);
  if (session) redirect(redirectTo);
  return <PanelLoginForm redirectTo={redirectTo} />;
}
