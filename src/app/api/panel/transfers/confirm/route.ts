import type { NextRequest } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import {
  getClientIp,
  getUserAgent,
  jsonError,
  jsonOk,
  parseJsonBody,
  rateLimited,
  unexpectedError,
} from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { panelTransferConfirmSchema } from "@/lib/validations";
import { ContractNotPendingError, NotFoundError, StaleTransferError } from "@/services/errors";
import { confirmTransferFromPanel } from "@/services/panel-transfers.service";

import { pinErrorResponse } from "../../_lib/pin";
import { requirePanelSession } from "../../_lib/session";

const SCOPE = "panel.transfers.confirm";

/**
 * `POST /api/panel/transfers/confirm` con `{ contractId, programSlug, amount, pin }` (RF-12, SDD
 * §7.9, DECISIONS B20 b, A49). Exige la sesión y el PIN. `programSlug` y `amount` solo se comparan con
 * la BD. Es la única acción sobre una transferencia: no existe `reject`.
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelActionIp, ip);
    if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth.response;

    const body = await parseJsonBody(request, panelTransferConfirmSchema);
    if (!body.ok) return body.response;

    const { contract } = await confirmTransferFromPanel(body.data, {
      ip,
      userAgent: getUserAgent(request),
    });
    return jsonOk({
      reference: contract.reference,
      status: contract.status,
      serviceStartDate: contract.serviceStartDate!.toISOString(),
      serviceEndDate: contract.serviceEndDate!.toISOString(),
    });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return jsonError(404, "not_found", PANEL_API_MESSAGES.transferNotFound);
    }
    if (error instanceof ContractNotPendingError) {
      return jsonError(409, "contract_not_pending", PANEL_API_MESSAGES.transferNotPending);
    }
    if (error instanceof StaleTransferError) {
      return jsonError(409, "stale_transfer", PANEL_API_MESSAGES.staleTransfer);
    }
    const pinError = pinErrorResponse(error, SCOPE, {
      locked: PANEL_API_MESSAGES.transferPinLocked,
      invalid: PANEL_API_MESSAGES.invalidTransferPin,
    });
    return pinError ?? unexpectedError(SCOPE, error);
  }
}
