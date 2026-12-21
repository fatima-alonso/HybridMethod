import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { DELIVERY_DATE_MESSAGES } from "@/content/plan-delivery";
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
import { InvalidDeliveryDateError, NotFoundError, StalePlanBlockError } from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

import { requirePanelSession } from "./session";

/**
 * Lo común a las rutas de entregas del panel (SDD §7.9): rate limit, sesión, validación del body y
 * errores de negocio. Sin PIN: solo guardan un dato de referencia.
 */
export async function handleDeliveryRequest<Schema extends z.ZodType>(
  request: NextRequest,
  options: { schema: Schema; scope: string; notFoundMessage: string },
  action: (body: z.output<Schema>, context: RequestContext) => Promise<object | void>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, options.schema);
    if (!body.ok) return body.response;

    const result = await action(body.data, { ip, userAgent: getUserAgent(request) });
    return jsonOk({ ...result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", options.notFoundMessage);
    }
    if (error instanceof StalePlanBlockError) {
      return jsonError(409, "stale_block", PANEL_API_MESSAGES.staleBlock);
    }
    if (error instanceof InvalidDeliveryDateError) {
      return jsonError(422, "invalid_date", DELIVERY_DATE_MESSAGES[error.reason]);
    }
    return unexpectedError(options.scope, error);
  }
}
