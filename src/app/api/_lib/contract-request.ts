import type { NextResponse } from "next/server";
import type { z } from "zod";

import { WAITLIST_API_MESSAGES } from "@/content/places";
import { jsonError, readJson, validateBody } from "@/lib/http";
import { NoPlaceError, SavedDataMissingError } from "@/services/errors";
import { getSavedContact } from "@/services/waitlist.service";

type Contact = { fullName: string; whatsapp: string };

/**
 * Body de una contratación: el formulario completo o, con `savedData: true` (quien continúa desde el
 * correo de la lista de espera, Fase 17), sin nombre ni WhatsApp: se toman de la BD con el correo de la
 * sesión.
 */
export async function parseContractBody<
  Full extends z.ZodType<Contact>,
  Saved extends z.ZodType<object>,
>(
  request: Parameters<typeof readJson>[0],
  schemas: { full: Full; saved: Saved },
  verifiedEmail: string,
): Promise<
  | { ok: true; data: z.output<Full> | (z.output<Saved> & Contact) }
  | { ok: false; response: NextResponse }
> {
  const raw = await readJson(request);
  if (!raw.ok) return raw;
  const saved = (raw.data as { savedData?: unknown } | null)?.savedData === true;
  if (!saved) return validateBody(raw.data, schemas.full);
  const body = validateBody(raw.data, schemas.saved);
  if (!body.ok) return body;
  return { ok: true, data: { ...body.data, ...(await getSavedContact(verifiedEmail)) } };
}

/** Errores del cupo al contratar (Fase 17, DECISIONS A53), o `null` si es otro. */
export function placeErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof NoPlaceError) {
    return jsonError(409, "no_place", WAITLIST_API_MESSAGES.noPlace, { waiting: error.waiting });
  }
  if (error instanceof SavedDataMissingError) {
    return jsonError(409, "saved_data_missing", WAITLIST_API_MESSAGES.savedDataMissing);
  }
  return null;
}
