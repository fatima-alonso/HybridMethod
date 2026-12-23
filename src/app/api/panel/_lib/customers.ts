import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";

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
import { consumeRateLimit, RATE_LIMITS, type RateLimitRule } from "@/lib/rate-limit";
import { EmailDeliveryError } from "@/services/email.service";
import {
  EmailInUseError,
  InvalidEmailError,
  NotFoundError,
  StripeCustomerUpdateError,
} from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

import { pinErrorResponse } from "./pin";
import { requirePanelSession } from "./session";

/**
 * Lo común a editar los datos de un cliente (Fase 15, SDD §7.9): rate limit, sesión, validación del
 * body y errores.
 */
export async function handleCustomerEdit<Schema extends z.ZodType>(
  request: NextRequest,
  options: { schema: Schema; scope: string; stripeFailed?: string; limit?: RateLimitRule },
  action: (body: z.output<Schema>, context: RequestContext) => Promise<object | NextResponse>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(options.limit ?? RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, options.schema);
    if (!body.ok) return body.response;

    const result = await action(body.data, { ip, userAgent: getUserAgent(request) });
    return result instanceof NextResponse ? result : jsonOk({ ...result });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.customerNotFound);
    }
    if (error instanceof EmailInUseError) {
      return jsonError(409, "email_in_use", PANEL_API_MESSAGES.emailInUse);
    }
    if (error instanceof InvalidEmailError) {
      return jsonError(422, "invalid_email", error.message);
    }
    if (error instanceof EmailDeliveryError) {
      return jsonError(502, "email_failed", PANEL_API_MESSAGES.emailCodeNotSent);
    }
    if (error instanceof StripeCustomerUpdateError) {
      console.error(`[${options.scope}] Stripe no cambió los datos:`, error.stripeErrorName);
      return jsonError(
        502,
        "stripe_failed",
        options.stripeFailed ?? PANEL_API_MESSAGES.stripeEmailFailed,
      );
    }
    const pinError = pinErrorResponse(error, options.scope, {
      locked: PANEL_API_MESSAGES.emailChangePinLocked,
      invalid: PANEL_API_MESSAGES.invalidEmailChangePin,
    });
    return pinError ?? unexpectedError(options.scope, error);
  }
}
