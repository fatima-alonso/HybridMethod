import type { NextRequest, NextResponse } from "next/server";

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
import { panelInitialTestsSchema } from "@/lib/validations";
import { NoCurrentMonthError, NotFoundError } from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

import { requirePanelSession } from "../../_lib/session";

/**
 * Lo común a crear y cancelar el enlace de las pruebas (SDD §7.10): rate limit, sesión, validación y
 * errores. Sin PIN: no envían correos ni cambian pagos.
 */
export async function handlePanelTestsRequest(
  request: NextRequest,
  scope: string,
  action: (body: { customerId: string }, context: RequestContext) => Promise<object | void>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, panelInitialTestsSchema);
    if (!body.ok) return body.response;

    return jsonOk({ ...(await action(body.data, { ip, userAgent: getUserAgent(request) })) });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.customerNotFound);
    }
    if (error instanceof NoCurrentMonthError) {
      return jsonError(409, "no_current_month", TESTS_API_MESSAGES.noCurrentMonth);
    }
    return unexpectedError(scope, error);
  }
}
