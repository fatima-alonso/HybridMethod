import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { PANEL_WAITLIST_MESSAGES } from "@/content/panel-waitlist";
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
  AlreadyHasPlaceError,
  CannotInviteError,
  NotFoundError,
  QuotaFullError,
  StaleWaitlistError,
} from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

import { pinErrorResponse } from "../../_lib/pin";
import { requirePanelSession } from "../../_lib/session";

/** Lo común a las rutas de la lista de espera del panel (Fase 17, SDD §7.9). */
export async function handleWaitlistAction<S extends z.ZodType>(
  request: NextRequest,
  options: { scope: string; schema: S; limit?: RateLimitRule },
  action: (body: z.output<S>, context: RequestContext) => Promise<object | void>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(options.limit ?? RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, options.schema);
    if (!body.ok) return body.response;
    return jsonOk({ ...(await action(body.data, { ip, userAgent: getUserAgent(request) })) });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof StaleWaitlistError) {
      return jsonError(409, "stale_waitlist", PANEL_WAITLIST_MESSAGES.stale);
    }
    if (error instanceof QuotaFullError) {
      return jsonError(409, "quota_full", PANEL_WAITLIST_MESSAGES.quotaFull);
    }
    if (error instanceof AlreadyHasPlaceError) {
      return jsonError(409, "already_has_place", PANEL_WAITLIST_MESSAGES.alreadyHasPlace);
    }
    if (error instanceof CannotInviteError) {
      return jsonError(409, "cannot_invite", PANEL_WAITLIST_MESSAGES[error.reason]);
    }
    if (error instanceof EmailDeliveryError) {
      return jsonError(502, "email_failed", PANEL_WAITLIST_MESSAGES.emailFailed);
    }
    const pinError = pinErrorResponse(error, options.scope, {
      locked: PANEL_WAITLIST_MESSAGES.pinLocked,
      invalid: PANEL_WAITLIST_MESSAGES.invalidPin,
    });
    return pinError ?? unexpectedError(options.scope, error);
  }
}
