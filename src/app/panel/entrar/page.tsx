import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { PanelLoginForm } from "@/components/panel/PanelLoginForm";
import { Logo } from "@/components/shared/Logo";
import { PANEL_LOGIN, PANEL_META } from "@/content/panel";

import { PANEL_HOME_PATH, readPanelPageSession } from "../_lib/session";

export const metadata: Metadata = { title: PANEL_META.loginTitle };

/**
 * `GET /panel/entrar` (SDD §7.9): correo → código + PIN. Si ya hay una sesión válida, lleva a
 * Clientes.
 */
export default function PanelLoginPage() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-12"
    >
      <Logo variant="horizontal" priority className="w-64" />
      <h1 className="mt-10 text-5xl">{PANEL_LOGIN.title}</h1>
      <div className="mt-8">
        <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
          <LoginGate />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginGate() {
  await connection();
  const session = await readPanelPageSession().catch(() => null);
  if (session) redirect(PANEL_HOME_PATH);
  return <PanelLoginForm redirectTo={PANEL_HOME_PATH} />;
}
