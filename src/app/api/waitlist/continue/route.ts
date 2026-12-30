import type { NextRequest } from "next/server";

import { rateLimited } from "@/lib/http";
import { requestOfferCode } from "@/services/waitlist.service";

import { handleWithToken } from "../_lib/handle";

/**
 * `POST /api/waitlist/continue` con `{ token }` (Fase 17, SDD §7.12, DECISIONS A53): "Continuar con mi
 * pago". Manda un código al correo del cliente; el enlace solo no autoriza ninguna contratación (RN-12).
 */
export async function POST(request: NextRequest) {
  return handleWithToken(request, "waitlist.continue", async (token) => {
    const { email, result } = await requestOfferCode(token);
    if (result.status === "rate_limited") return rateLimited(result.retryAfterSeconds);
    return { email };
  });
}
