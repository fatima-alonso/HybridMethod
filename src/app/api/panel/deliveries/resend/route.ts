import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { jsonError, jsonOk } from "@/lib/http";
import { panelDeliveryResendSchema } from "@/lib/validations";
import { resendPlan } from "@/services/plan-email.service";

import { handlePlanEmailRequest } from "../../_lib/plan-email";

/**
 * `POST /api/panel/deliveries/resend` (SDD §7.9, DECISIONS A45): envía el PDF del bloque más
 * reciente, por primera vez o de nuevo. Exige la sesión y el PIN. `502` si el correo no salió.
 */
export async function POST(request: NextRequest) {
  const outcome = await handlePlanEmailRequest(
    request,
    {
      schema: panelDeliveryResendSchema,
      scope: "panel.deliveries.resend",
      notFoundMessage: PANEL_API_MESSAGES.blockNotFound,
    },
    resendPlan,
  );
  if ("response" in outcome) return outcome.response;
  return outcome.result.emailed
    ? jsonOk({ emailed: true })
    : jsonError(502, "email_failed", PANEL_API_MESSAGES.planEmailFailed);
}
