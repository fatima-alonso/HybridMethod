import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { panelDeliveryCorrectSchema } from "@/lib/validations";
import { correctDelivery } from "@/services/delivery.service";

import { handleDeliveryRequest } from "../../_lib/deliveries";

/**
 * `POST /api/panel/deliveries/correct` con `{ blockId, deliveredOn, weeks }` (SDD §7.9, DECISIONS
 * A44): corrige el bloque más reciente de un cliente. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handleDeliveryRequest(
    request,
    {
      schema: panelDeliveryCorrectSchema,
      scope: "panel.deliveries.correct",
      notFoundMessage: PANEL_API_MESSAGES.blockNotFound,
    },
    (body, context) => correctDelivery(body, context),
  );
}
