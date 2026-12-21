import type { NextRequest, NextResponse } from "next/server";

import type { AuthSession } from "@/generated/prisma/client";
import { PANEL_API_MESSAGES } from "@/content/panel";
import { jsonError } from "@/lib/http";
import { clearedPanelCookieOptions, panelCookieName } from "@/lib/panel-cookie";
import { getPanelSession } from "@/services/panel-auth.service";

/** Token de la cookie del panel en la solicitud. */
export function panelTokenFrom(request: NextRequest): string | undefined {
  return request.cookies.get(panelCookieName())?.value;
}

/** `401 session_required` que además borra la cookie (vencida, cerrada o alterada). */
export function sessionRequired(): NextResponse {
  const response = jsonError(401, "session_required", PANEL_API_MESSAGES.sessionRequired);
  response.cookies.set(panelCookieName(), "", clearedPanelCookieOptions());
  return response;
}

/**
 * Exige la sesión del panel (Fase 9, DECISIONS A43): toda ruta de `/api/panel/*`, salvo las de
 * inicio de sesión, empieza con esto.
 */
export async function requirePanelSession(
  request: NextRequest,
): Promise<{ ok: true; session: AuthSession } | { ok: false; response: NextResponse }> {
  const session = await getPanelSession(panelTokenFrom(request));
  return session ? { ok: true, session } : { ok: false, response: sessionRequired() };
}
