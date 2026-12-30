import type { NextRequest } from "next/server";
import { z } from "zod";

import { leaveWaitlist } from "@/services/waitlist.service";

import { handleWithSession } from "../_lib/handle";

/** `POST /api/waitlist/leave` (Fase 17, SDD §7.12): "Salir de la lista", con la sesión de verificación. */
export async function POST(request: NextRequest) {
  return handleWithSession(
    request,
    { scope: "waitlist.leave", schema: z.object({}) },
    async (_body, email, context) => {
      await leaveWaitlist(email, context);
      return {};
    },
  );
}
