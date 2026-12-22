import type { NextRequest } from "next/server";

import { TESTS_API_MESSAGES } from "@/content/initial-tests";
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
import { panelInitialTestsLinkSchema } from "@/lib/validations";
import { NoCurrentMonthError, NotFoundError } from "@/services/errors";
import { requestInitialTests } from "@/services/initial-tests.service";

import { requirePanelSession } from "../../_lib/session";

/**
 * `POST /api/panel/initial-tests/link` con `{ customerId }` (SDD §7.10, DECISIONS A47): crea un
 * enlace al formulario de pruebas del cliente y lo devuelve una sola vez. Exige la sesión, sin PIN:
 * no envía correos ni cambia pagos.
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, panelInitialTestsLinkSchema);
    if (!body.ok) return body.response;

    return jsonOk(await requestInitialTests(body.data, { ip, userAgent: getUserAgent(request) }));
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.customerNotFound);
    }
    if (error instanceof NoCurrentMonthError) {
      return jsonError(409, "no_current_month", TESTS_API_MESSAGES.noCurrentMonth);
    }
    return unexpectedError("panel.initial-tests.link", error);
  }
}
