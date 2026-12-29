import type { NextRequest } from "next/server";

import { rateLimited } from "@/lib/http";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { panelEmailChangeRequestSchema } from "@/lib/validations";
import { requestCustomerEmailChange } from "@/services/panel-customer-edit.service";

import { handleCustomerEdit } from "../../../_lib/customers";

/**
 * `POST /api/panel/customers/email/request` con `{ customerId, email }` (Fase 15, SDD §7.9, DECISIONS
 * A50): manda un código al correo nuevo. Exige la sesión y no cambia nada todavía.
 */
export async function POST(request: NextRequest) {
  return handleCustomerEdit(
    request,
    {
      schema: panelEmailChangeRequestSchema,
      scope: "panel.customers.email.request",
      limit: RATE_LIMITS.panelEmailChangeIp,
    },
    async (body) => {
      const result = await requestCustomerEmailChange(body);
      return result.status === "rate_limited" ? rateLimited(result.retryAfterSeconds) : {};
    },
  );
}
