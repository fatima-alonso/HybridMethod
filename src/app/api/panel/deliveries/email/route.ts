import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { jsonOk } from "@/lib/http";
import { panelDeliveryEmailSchema } from "@/lib/validations";
import { recordAndSendPlan } from "@/services/plan-email.service";

import { handlePlanEmailRequest } from "../../_lib/plan-email";

/**
 * `POST /api/panel/deliveries/email` (SDD §7.9, DECISIONS A45): registra una entrega y envía su PDF
 * al cliente. Exige la sesión y el PIN. Si el correo falla responde `200` con `emailed: false`: la
 * entrega sí quedó registrada.
 */
export async function POST(request: NextRequest) {
  const outcome = await handlePlanEmailRequest(
    request,
    {
      schema: panelDeliveryEmailSchema,
      scope: "panel.deliveries.email",
      notFoundMessage: PANEL_API_MESSAGES.customerNotFound,
    },
    recordAndSendPlan,
  );
  if ("response" in outcome) return outcome.response;
  const { block, emailed } = outcome.result;
  return jsonOk({ ...block, emailed });
}
