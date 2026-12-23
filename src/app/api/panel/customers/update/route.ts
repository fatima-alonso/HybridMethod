import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { panelCustomerUpdateSchema } from "@/lib/validations";
import { updateCustomerContact } from "@/services/panel-customer-edit.service";

import { handleCustomerEdit } from "../../_lib/customers";

/**
 * `POST /api/panel/customers/update` con `{ customerId, fullName, whatsapp: { country, number } }` (Fase
 * 15, SDD §7.9, DECISIONS A50). Exige la sesión, sin PIN. También cambia en Stripe. Cualquier otro campo se ignora.
 */
export async function POST(request: NextRequest) {
  return handleCustomerEdit(
    request,
    {
      schema: panelCustomerUpdateSchema,
      scope: "panel.customers.update",
      stripeFailed: PANEL_API_MESSAGES.stripeContactFailed,
    },
    (body, context) => updateCustomerContact(body, context),
  );
}
