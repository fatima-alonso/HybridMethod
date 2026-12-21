import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import {
  getClientIp,
  getUserAgent,
  jsonError,
  jsonOk,
  parseJsonBody,
  rateLimited,
  unexpectedError,
} from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { panelDeliverySchema } from "@/lib/validations";
import { recordDeliveryFromPanel } from "@/services/delivery.service";
import { InvalidDeliveryDateError, NotFoundError } from "@/services/errors";

import { requirePanelSession } from "../_lib/session";

/**
 * `POST /api/panel/deliveries` con `{ servicePeriodId, deliveredOn }` (SDD §7.9, DECISIONS A43):
 * registra la entrega del plan de un mes desde la ficha del cliente. Exige la sesión del panel;
 * sin PIN, como el botón del correo (solo guarda un dato de referencia).
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, panelDeliverySchema);
    if (!body.ok) return body.response;

    const result = await recordDeliveryFromPanel(body.data, {
      ip,
      userAgent: getUserAgent(request),
    });
    return jsonOk({ ...result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.periodNotFound);
    }
    if (error instanceof InvalidDeliveryDateError) {
      return jsonError(
        422,
        "invalid_date",
        error.reason === "future" ? PANEL_API_MESSAGES.future : PANEL_API_MESSAGES.beforePayment,
      );
    }
    return unexpectedError("panel.deliveries", error);
  }
}
