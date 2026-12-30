import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { WAITLIST_API_MESSAGES } from "@/content/places";
import {
  getClientIp,
  getUserAgent,
  getVerificationSession,
  jsonError,
  jsonOk,
  parseJsonBody,
  rateLimited,
  unexpectedError,
} from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { waitlistTokenSchema } from "@/lib/validations";
import { EmailDeliveryError } from "@/services/email.service";
import {
  AlreadyHasPlaceError,
  OfferUnavailableError,
  ProgramUnavailableError,
} from "@/services/errors";
import type { RequestContext } from "@/services/transfer.service";

/** Lo común a las rutas de la lista de espera (Fase 17, SDD §7.12). */
async function handle<S extends z.ZodType>(
  request: NextRequest,
  options: { scope: string; schema: S },
  action: (body: z.output<S>, context: RequestContext) => Promise<object | NextResponse>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.waitlistIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);
    const body = await parseJsonBody(request, options.schema);
    if (!body.ok) return body.response;
    const result = await action(body.data, { ip, userAgent: getUserAgent(request) });
    return result instanceof Response ? result : jsonOk({ ...result });
  } catch (error) {
    if (error instanceof AlreadyHasPlaceError) {
      return jsonError(409, "already_has_place", WAITLIST_API_MESSAGES.alreadyHasPlace);
    }
    if (error instanceof OfferUnavailableError) {
      return jsonError(404, "offer_unavailable", WAITLIST_API_MESSAGES.offerUnavailable);
    }
    if (error instanceof ProgramUnavailableError) {
      return jsonError(422, "program_unavailable", "Ese programa no está disponible por ahora.");
    }
    if (error instanceof EmailDeliveryError) {
      return jsonError(502, "email_failed", WAITLIST_API_MESSAGES.codeNotSent);
    }
    return unexpectedError(options.scope, error);
  }
}

/** Rutas con el correo verificado en la sesión (RN-12). */
export function handleWithSession<S extends z.ZodType>(
  request: NextRequest,
  options: { scope: string; schema: S },
  action: (body: z.output<S>, email: string, context: RequestContext) => Promise<object>,
): Promise<NextResponse> {
  return handle(request, options, async (body, context) => {
    const session = getVerificationSession(request);
    if (session) return action(body, session.email, context);
    return jsonError(
      401,
      "verification_required",
      "Tu verificación de correo venció. Vuelve a verificar tu correo para continuar.",
    );
  });
}

/** Rutas del enlace del correo: solo el token. */
export function handleWithToken(
  request: NextRequest,
  scope: string,
  action: (token: string, context: RequestContext) => Promise<object | NextResponse>,
): Promise<NextResponse> {
  return handle(request, { scope, schema: waitlistTokenSchema }, ({ token }, context) =>
    action(token, context),
  );
}
