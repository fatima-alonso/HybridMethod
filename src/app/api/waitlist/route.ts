import type { NextRequest } from "next/server";

import { WAITLIST_WHATSAPP } from "@/content/places";
import { getWhatsAppNumber } from "@/lib/config";
import { waitlistJoinSchema } from "@/lib/validations";
import { firstNameOf, joinWaitlist } from "@/services/waitlist.service";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { handleWithSession } from "./_lib/handle";

/**
 * `POST /api/waitlist` (Fase 17, SDD §7.12, DECISIONS A53): "Unirme a la lista". Exige la sesión de
 * verificación: el correo sale de la cookie.
 */
export async function POST(request: NextRequest) {
  return handleWithSession(
    request,
    { scope: "waitlist.join", schema: waitlistJoinSchema },
    async (body, email, context) => {
      const { entry, customer, program } = await joinWaitlist(
        {
          verifiedEmail: email,
          fullName: body.fullName,
          whatsapp: body.whatsapp,
          programSlug: body.program,
          paymentType: body.paymentType,
        },
        context,
      );
      const number = getWhatsAppNumber();
      return {
        firstName: firstNameOf(customer),
        email: customer.email,
        programName: program.name,
        paymentType: entry.paymentType,
        whatsappUrl: number
          ? buildWhatsAppLink(number, WAITLIST_WHATSAPP(customer.fullName, program.name))
          : null,
      };
    },
  );
}
