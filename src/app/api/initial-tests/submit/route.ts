import type { NextRequest } from "next/server";

import { submitInitialTests } from "@/services/initial-tests.service";

import { handleInitialTestsRequest } from "../_lib/handle";

/**
 * `POST /api/initial-tests/submit` con `{ token, results, comment }` (SDD §7.10, DECISIONS A47):
 * envía los resultados completos, o los corrige si ya se habían enviado. Ferro recibe un correo.
 */
export async function POST(request: NextRequest) {
  return handleInitialTestsRequest(
    request,
    { scope: "initial-tests.submit", limitByLink: true },
    (body, context) => submitInitialTests(body, context),
  );
}
