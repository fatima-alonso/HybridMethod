import type { NextRequest } from "next/server";

import { declineOffer } from "@/services/waitlist.service";

import { handleWithToken } from "../_lib/handle";

/**
 * `POST /api/waitlist/decline` con `{ token }` (Fase 17, SDD §7.12, DECISIONS A53): "Ya no me interesa",
 * ya confirmado con el botón. Repetirlo responde lo mismo.
 */
export async function POST(request: NextRequest) {
  return handleWithToken(request, "waitlist.decline", async (token, context) => {
    await declineOffer(token, context);
    return {};
  });
}
