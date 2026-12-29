import type { NextRequest } from "next/server";

import { rateLimited } from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { emailInitialTests } from "@/services/initial-tests.service";

import { handlePanelTestsRequest } from "../_lib/handle";

/**
 * `POST /api/panel/initial-tests/email` con `{ customerId }` (SDD §7.10, DECISIONS A48): le manda al
 * cliente un enlace nuevo a su formulario, con la guía de su programa. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handlePanelTestsRequest(request, "panel.initial-tests.email", async (body, context) => {
    const limit = await consumeRateLimit(RATE_LIMITS.panelTestsEmailCustomer, body.customerId);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);
    await emailInitialTests(body, context);
  });
}
