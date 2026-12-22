import type { NextRequest } from "next/server";

import { requestInitialTests } from "@/services/initial-tests.service";

import { handlePanelTestsRequest } from "../_lib/handle";

/**
 * `POST /api/panel/initial-tests/link` con `{ customerId }` (SDD §7.10, DECISIONS A47): crea un
 * enlace al formulario de pruebas del cliente y lo devuelve una sola vez. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handlePanelTestsRequest(request, "panel.initial-tests.link", (body, context) =>
    requestInitialTests(body, context),
  );
}
