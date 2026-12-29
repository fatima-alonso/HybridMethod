import type { NextRequest } from "next/server";

import { RENEWAL_OPT_OUT_PAGE } from "@/content/renewal";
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
import { renewalOptOutSchema } from "@/lib/validations";
import { RenewalLinkUnavailableError } from "@/services/errors";
import { optOutOfRenewalReminders } from "@/services/renewal-reminder.service";

/**
 * `POST /api/renewal-reminders/stop` con `{ token }` (SDD §7.11, DECISIONS A51): el cliente deja de
 * recibir los recordatorios de renovación. Repetirlo responde lo mismo.
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.renewalOptOutIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const body = await parseJsonBody(request, renewalOptOutSchema);
    if (!body.ok) return body.response;

    await optOutOfRenewalReminders(body.data.token, { ip, userAgent: getUserAgent(request) });
    return jsonOk({});
  } catch (error) {
    if (error instanceof RenewalLinkUnavailableError) {
      return jsonError(404, "link_unavailable", RENEWAL_OPT_OUT_PAGE.invalid);
    }
    return unexpectedError("renewal-reminders.stop", error);
  }
}
