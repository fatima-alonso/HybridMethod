import type { NextRequest } from "next/server";

import { panelInvitationRemoveSchema } from "@/lib/validations";
import { removeInvitation } from "@/services/panel-waitlist.service";

import { handleWaitlistAction } from "../_lib/handle";

/** `POST /api/panel/waitlist/uninvite` con `{ invitationId }`: quita la invitación de un amigo que todavía no paga (Fase 17, SDD §7.9, DECISIONS A53). */
export async function POST(request: NextRequest) {
  return handleWaitlistAction(
    request,
    { scope: "panel.waitlist.uninvite", schema: panelInvitationRemoveSchema },
    (body, context) => removeInvitation(body.invitationId, context),
  );
}
