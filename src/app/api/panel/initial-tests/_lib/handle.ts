import { NextResponse, type NextRequest } from "next/server";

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
import { EmailDeliveryError } from "@/services/email.service";
import { InitialTestsClosedError, NoCurrentMonthError, NotFoundError } from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

import { requirePanelSession } from "../../_lib/session";

/**
 * Lo común a crear, enviar y cancelar el enlace de las pruebas (SDD §7.10): rate limit, sesión,
 * validación y errores. Sin PIN: no cambian pagos y el enlace solo se le manda al propio cliente.
 */
export async function handlePanelTestsRequest(
  request: NextRequest,
  scope: string,
  action: (
    body: { customerId: string },
    context: RequestContext,
  ) => Promise<object | void | NextResponse>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, panelInitialTestsSchema);
    if (!body.ok) return body.response;

    const result = await action(body.data, { ip, userAgent: getUserAgent(request) });
    return result instanceof NextResponse ? result : jsonOk({ ...result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.customerNotFound);
    }
    if (error instanceof NoCurrentMonthError) {
      return jsonError(409, "no_current_month", TESTS_API_MESSAGES.noCurrentMonth);
    }
    if (error instanceof InitialTestsClosedError) {
      return jsonError(409, "already_submitted", TESTS_API_MESSAGES.emailAlreadySubmitted);
    }
    if (error instanceof EmailDeliveryError) {
      return jsonError(502, "email_failed", TESTS_API_MESSAGES.emailFailed);
    }
    return unexpectedError(scope, error);
  }
}
