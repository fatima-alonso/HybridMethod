import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { jsonError } from "@/lib/http";
import { panelEmailChangeConfirmSchema } from "@/lib/validations";
import { confirmCustomerEmailChange } from "@/services/panel-customer-edit.service";

import { handleCustomerEdit } from "../../../_lib/customers";

/**
 * `POST /api/panel/customers/email/confirm` con `{ customerId, email, code, pin }` (Fase 15, SDD §7.9,
 * DECISIONS A50). Exige la sesión, el PIN y el código que llegó al correo nuevo.
 */
export async function POST(request: NextRequest) {
  return handleCustomerEdit(
    request,
    { schema: panelEmailChangeConfirmSchema, scope: "panel.customers.email.confirm" },
    async (body, context) => {
      const result = await confirmCustomerEmailChange(body, context);
      switch (result.status) {
        case "changed":
          return { email: result.email };
        case "invalid": {
          const { remainingAttempts } = result;
          return jsonError(
            400,
            "invalid_code",
            PANEL_API_MESSAGES.invalidEmailCode(remainingAttempts),
            { remainingAttempts },
          );
        }
        case "expired":
          return jsonError(400, "code_expired", PANEL_API_MESSAGES.emailCodeExpired);
        case "too_many_attempts":
          return jsonError(400, "too_many_attempts", PANEL_API_MESSAGES.emailCodeAttempts);
      }
    },
  );
}
