import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { DELIVERY_DATE_MESSAGES } from "@/content/plan-delivery";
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
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  InvalidApprovalPinError,
  InvalidDeliveryDateError,
  NotFoundError,
  PlanBlockWithoutDurationError,
  PlanPinLockedError,
  StalePlanBlockError,
} from "@/services/errors";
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
    return deliveryErrorResponse(error, options);
  }
}

/** Traduce los errores de las entregas y de su envío a respuestas HTTP (SDD §10). */
export function deliveryErrorResponse(
  error: unknown,
  options: { scope: string; notFoundMessage: string },
): NextResponse {
  if (error instanceof NotFoundError) {
    return jsonError(404, "not_found", options.notFoundMessage);
  }
  if (error instanceof StalePlanBlockError) {
    return jsonError(409, "stale_block", PANEL_API_MESSAGES.staleBlock);
  }
  if (error instanceof PlanBlockWithoutDurationError) {
    return jsonError(409, "missing_duration", PANEL_API_MESSAGES.missingDuration);
  }
  if (error instanceof InvalidDeliveryDateError) {
    return jsonError(422, "invalid_date", DELIVERY_DATE_MESSAGES[error.reason]);
  }
  if (error instanceof PlanPinLockedError) {
    const { retryAfterSeconds } = error;
    return jsonError(
      429,
      "pin_locked",
      PANEL_API_MESSAGES.pinLocked(Math.ceil(retryAfterSeconds / 60)),
      { retryAfterSeconds },
      { "Retry-After": String(retryAfterSeconds) },
    );
  }
  if (error instanceof InvalidApprovalPinError) {
    const remainingAttempts = error.remainingAttempts ?? 0;
    return jsonError(403, "invalid_pin", PANEL_API_MESSAGES.invalidPin(remainingAttempts), {
      remainingAttempts,
    });
  }
  if (error instanceof ApprovalPinNotConfiguredError) {
    console.error(`[${options.scope}] ${error.message}`);
    return jsonError(503, "service_unavailable", PANEL_API_MESSAGES.pinNotConfigured);
  }
  return unexpectedError(options.scope, error);
}
