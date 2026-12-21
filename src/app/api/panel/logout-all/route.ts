import type { NextRequest } from "next/server";

import {
  getClientIp,
  getUserAgent,
  jsonOk,
  requireJsonContentType,
  unexpectedError,
} from "@/lib/http";
import { clearedPanelCookieOptions, panelCookieName } from "@/lib/panel-cookie";
import { logoutAllPanelSessions } from "@/services/panel-auth.service";

import { requirePanelSession } from "../_lib/session";

/**
 * `POST /api/panel/logout-all` (SDD §7.9): cierra todas las sesiones del panel, en todos los
 * dispositivos (también la de esta solicitud). Exige la sesión.
 */
export async function POST(request: NextRequest) {
  const notJson = requireJsonContentType(request);
  if (notJson) return notJson;
  try {
    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;
    const closed = await logoutAllPanelSessions(auth.session, {
      ip: getClientIp(request),
      userAgent: getUserAgent(request),
    });
    const response = jsonOk({ closed });
    response.cookies.set(panelCookieName(), "", clearedPanelCookieOptions());
    return response;
  } catch (error) {
    return unexpectedError("panel.logout-all", error);
  }
}
