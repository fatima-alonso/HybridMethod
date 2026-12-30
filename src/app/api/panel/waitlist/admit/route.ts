import type { NextRequest } from "next/server";

import { panelAdmitSchema } from "@/lib/validations";
import { admitFromWaitlist } from "@/services/panel-waitlist.service";

import { handleWaitlistAction } from "../_lib/handle";

/** `POST /api/panel/waitlist/admit` con `{ entryId, friend, confirmOver }`: aparta un lugar y manda el correo. Sin PIN (Fase 17, SDD §7.9, DECISIONS A53). */
export async function POST(request: NextRequest) {
  return handleWaitlistAction(
    request,
    { scope: "panel.waitlist.admit", schema: panelAdmitSchema },
    (body, context) => admitFromWaitlist(body, context),
  );
}
