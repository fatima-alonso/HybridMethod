import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { ApprovalPinNotConfiguredError } from "@/lib/approval-pin";
import {
  getClientIp,
  getUserAgent,
  jsonError,
  jsonOk,
  parseJsonBody,
  rateLimited,
  unexpectedError,
} from "@/lib/http";
import { panelCookieName, panelCookieOptions } from "@/lib/panel-cookie";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { panelLoginSchema } from "@/lib/validations";
import { confirmPanelLogin } from "@/services/panel-auth.service";

/**
 * `POST /api/panel/login/confirm` con `{ email, code, pin }` (SDD §7.9, DECISIONS B20 a, A43).
 * Si los tres son correctos, abre una sesión de 14 días (cookie `__Host-hm_panel`). Cualquier
 * fallo responde lo mismo: no dice si falló el correo, el código o el PIN.
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await consumeRateLimit(RATE_LIMITS.panelLoginIp, ip);
    if (!ipLimit.allowed) return rateLimited(ipLimit.retryAfterSeconds);

    const body = await parseJsonBody(request, panelLoginSchema);
    if (!body.ok) return body.response;

    const emailLimit = await consumeRateLimit(RATE_LIMITS.panelLoginEmail, body.data.email);
    if (!emailLimit.allowed) return rateLimited(emailLimit.retryAfterSeconds);

    const result = await confirmPanelLogin(body.data, { ip, userAgent: getUserAgent(request) });
    if (result.status === "failed") {
      return jsonError(400, "invalid_login", PANEL_API_MESSAGES.invalidLogin);
    }
    const response = jsonOk({ expiresAt: result.session.expiresAt.toISOString() });
    response.cookies.set(panelCookieName(), result.token, panelCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof ApprovalPinNotConfiguredError) {
      console.error(`[panel.login.confirm] ${error.message}`);
      return jsonError(503, "service_unavailable", PANEL_API_MESSAGES.pinNotConfigured);
    }
    return unexpectedError("panel.login.confirm", error);
  }
}
