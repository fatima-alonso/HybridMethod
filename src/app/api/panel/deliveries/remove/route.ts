import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { panelDeliveryRemoveSchema } from "@/lib/validations";
import { removeDelivery } from "@/services/delivery.service";

import { handleDeliveryRequest } from "../../_lib/deliveries";

/**
 * `POST /api/panel/deliveries/remove` con `{ blockId }` (SDD §7.9, DECISIONS A44): quita el bloque
 * más reciente de un cliente. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handleDeliveryRequest(
    request,
    {
      schema: panelDeliveryRemoveSchema,
      scope: "panel.deliveries.remove",
      notFoundMessage: PANEL_API_MESSAGES.blockNotFound,
    },
    (body, context) => removeDelivery(body, context),
  );
}
