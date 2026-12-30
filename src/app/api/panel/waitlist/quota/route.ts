import type { NextRequest } from "next/server";

import { panelQuotaSchema } from "@/lib/validations";
import { changeQuota } from "@/services/panel-waitlist.service";

import { handleWaitlistAction } from "../_lib/handle";

/** `POST /api/panel/waitlist/quota` con `{ clients, friends, pin }`: cambia el cupo. Pide el PIN aunque haya sesión (Fase 17, SDD §7.9, DECISIONS A53). */
export async function POST(request: NextRequest) {
  return handleWaitlistAction(
    request,
    { scope: "panel.waitlist.quota", schema: panelQuotaSchema },
    (body, context) => changeQuota(body, context),
  );
}
