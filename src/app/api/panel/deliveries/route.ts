import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { panelDeliverySchema } from "@/lib/validations";
import { recordDeliveryFromPanel } from "@/services/delivery.service";

import { handleDeliveryRequest } from "../_lib/deliveries";

/**
 * `POST /api/panel/deliveries` con `{ customerId, latestBlockId, deliveredOn, weeks }` (SDD §7.9,
 * DECISIONS A44): registra un bloque de plan desde la ficha del cliente. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handleDeliveryRequest(
    request,
    {
      schema: panelDeliverySchema,
      scope: "panel.deliveries",
      notFoundMessage: PANEL_API_MESSAGES.customerNotFound,
    },
    (body, context) => recordDeliveryFromPanel(body, context),
  );
}
