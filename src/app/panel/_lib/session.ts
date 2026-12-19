import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { AuthSession } from "@/generated/prisma/client";
import { panelCookieName } from "@/lib/panel-cookie";
import { getPanelSession } from "@/services/panel-auth.service";

export const PANEL_LOGIN_PATH = "/panel/entrar";
export const PANEL_HOME_PATH = "/panel/clientes";

/** Sesión del panel de la cookie de esta solicitud, o `null`. */
export async function readPanelPageSession(): Promise<AuthSession | null> {
  const token = (await cookies()).get(panelCookieName())?.value;
  return getPanelSession(token);
}

/**
 * Exige la sesión del panel en una página (Fase 9, DECISIONS A43): sin una válida, redirige a
 * "Entrar al panel". Cada página del panel la llama antes de leer datos (no basta el layout: no se
 * vuelve a ejecutar en cada navegación).
 */
export async function requirePanelPageSession(): Promise<AuthSession> {
  const session = await readPanelPageSession();
  if (!session) redirect(PANEL_LOGIN_PATH);
  return session;
}
