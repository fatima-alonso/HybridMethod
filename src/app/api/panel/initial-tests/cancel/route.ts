import type { NextRequest } from "next/server";

import { cancelInitialTestLinks } from "@/services/initial-tests.service";

import { handlePanelTestsRequest } from "../_lib/handle";

/**
 * `POST /api/panel/initial-tests/cancel` con `{ customerId }` (SDD §7.10, DECISIONS A47): desactiva
 * los enlaces vigentes del cliente, sin borrar su avance ni sus resultados. Exige la sesión.
 */
export async function POST(request: NextRequest) {
  return handlePanelTestsRequest(request, "panel.initial-tests.cancel", (body, context) =>
    cancelInitialTestLinks(body, context),
  );
}
