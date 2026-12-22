import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { TESTS_API_MESSAGES, TESTS_PAGE } from "@/content/initial-tests";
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
import { initialTestsSchema } from "@/lib/validations";
import {
  InitialTestsClosedError,
  InvalidTestResultsError,
  TestsLinkUnavailableError,
} from "@/services/errors";
import type { InitialTestsForm } from "@/services/initial-tests.service";
import type { RequestContext } from "@/services/transfer.service";

type Body = z.output<typeof initialTestsSchema>;

/**
 * Lo común a guardar y enviar las pruebas iniciales (SDD §7.10): rate limit, validación y errores.
 * El acceso lo da el token del enlace, que viaja en el body. Responde el formulario ya actualizado.
 */
export async function handleInitialTestsRequest(
  request: NextRequest,
  options: { scope: string; limitByLink: boolean },
  action: (body: Body, context: RequestContext) => Promise<InitialTestsForm>,
): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.initialTestsIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const body = await parseJsonBody(request, initialTestsSchema);
    if (!body.ok) return body.response;

    if (options.limitByLink) {
      const byLink = await consumeRateLimit(RATE_LIMITS.initialTestsSubmitLink, body.data.token);
      if (!byLink.allowed) return rateLimited(byLink.retryAfterSeconds);
    }

    return jsonOk({ form: await action(body.data, { ip, userAgent: getUserAgent(request) }) });
  } catch (error) {
    if (error instanceof TestsLinkUnavailableError) {
      return jsonError(404, "link_unavailable", TESTS_API_MESSAGES.linkUnavailable);
    }
    if (error instanceof InitialTestsClosedError) {
      return error.reason === "plan_delivered"
        ? jsonError(409, "plan_delivered", TESTS_API_MESSAGES.planDelivered)
        : jsonError(409, "already_submitted", TESTS_API_MESSAGES.alreadySubmitted);
    }
    if (error instanceof InvalidTestResultsError) {
      // Las mismas claves que un error de validación de Zod en `results`.
      const fields = Object.fromEntries(
        Object.entries(error.fields).map(([key, message]) => [`results.${key}`, message]),
      );
      return jsonError(400, "invalid_input", TESTS_PAGE.fixErrors, { fields });
    }
    return unexpectedError(options.scope, error);
  }
}
