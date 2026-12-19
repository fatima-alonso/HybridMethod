import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { getClientIp, jsonOk, parseJsonBody, rateLimited, unexpectedError } from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { panelCodeRequestSchema } from "@/lib/validations";
import { EmailDeliveryError } from "@/services/email.service";
import { requestPanelLoginCode } from "@/services/panel-auth.service";

/**
 * `POST /api/panel/login/request` con `{ email }` (SDD §7.9, DECISIONS A43). Misma respuesta para
 * cualquier correo, también si el correo de Ferro no se pudo enviar (se registra en el log); solo
 * `PANEL_LOGIN_EMAIL` recibe un código.
 */
export async function POST(request: NextRequest) {
  try {
    const limit = await consumeRateLimit(RATE_LIMITS.panelCodeRequestIp, getClientIp(request));
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const body = await parseJsonBody(request, panelCodeRequestSchema);
    if (!body.ok) return body.response;

    const result = await requestPanelLoginCode(body.data.email);
    if (result.status === "rate_limited") return rateLimited(result.retryAfterSeconds);
    return jsonOk({ message: PANEL_API_MESSAGES.codeSent });
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      // Misma respuesta: un 502 diría que el correo es el autorizado (solo a él se le envía).
      console.error("[panel.login.request]", error.message);
      return jsonOk({ message: PANEL_API_MESSAGES.codeSent });
    }
    return unexpectedError("panel.login.request", error);
  }
}
