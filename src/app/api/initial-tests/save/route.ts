import type { NextRequest } from "next/server";

import { saveInitialTestsDraft } from "@/services/initial-tests.service";

import { handleInitialTestsRequest } from "../_lib/handle";

/**
 * `POST /api/initial-tests/save` con `{ token, results, comment }` (SDD §7.10, DECISIONS A47):
 * guarda el avance del cliente. Acepta campos vacíos y no le avisa a Ferro.
 */
export async function POST(request: NextRequest) {
  return handleInitialTestsRequest(
    request,
    { scope: "initial-tests.save", limitByLink: false },
    (body) => saveInitialTestsDraft(body),
  );
}
