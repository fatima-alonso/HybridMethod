import type { NextRequest } from "next/server";

import {
  getClientIp,
  getUserAgent,
  jsonOk,
  requireJsonContentType,
  unexpectedError,
} from "@/lib/http";
import { clearedPanelCookieOptions, panelCookieName } from "@/lib/panel-cookie";
import { logoutPanel } from "@/services/panel-auth.service";

import { panelTokenFrom } from "../_lib/session";

/**
 * `POST /api/panel/logout` (SDD §7.9): cierra la sesión de este dispositivo y borra la cookie.
 * Sin body, pero exige `application/json` (defensa contra CSRF, SDD §9.5). Responde 200 aunque
 * la sesión ya no existiera.
 */
export async function POST(request: NextRequest) {
  const notJson = requireJsonContentType(request);
  if (notJson) return notJson;
  try {
    await logoutPanel(panelTokenFrom(request), {
      ip: getClientIp(request),
      userAgent: getUserAgent(request),
    });
    const response = jsonOk({});
    response.cookies.set(panelCookieName(), "", clearedPanelCookieOptions());
    return response;
  } catch (error) {
    return unexpectedError("panel.logout", error);
  }
}
