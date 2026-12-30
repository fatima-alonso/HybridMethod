import type { NextRequest } from "next/server";

import { RATE_LIMITS } from "@/lib/rate-limit";
import { panelInviteSchema } from "@/lib/validations";
import { inviteFriend } from "@/services/panel-waitlist.service";

import { handleWaitlistAction } from "../_lib/handle";

/** `POST /api/panel/waitlist/invite` con `{ email, confirmOver }`: aparta un lugar de amigos y manda la invitación. Sin PIN (Fase 17, SDD §7.9, DECISIONS A53). */
export async function POST(request: NextRequest) {
  return handleWaitlistAction(
    request,
    { scope: "panel.waitlist.invite", schema: panelInviteSchema, limit: RATE_LIMITS.panelInviteIp },
    (body, context) => inviteFriend(body, context),
  );
}
