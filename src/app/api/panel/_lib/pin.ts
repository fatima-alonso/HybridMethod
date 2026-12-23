import type { NextResponse } from "next/server";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { ApprovalPinNotConfiguredError } from "@/lib/approval-pin";
import { jsonError } from "@/lib/http";
import { InvalidApprovalPinError, PanelPinLockedError } from "@/services/errors";

/** Respuestas de las acciones del panel que piden el PIN (SDD §7.9), o `null` si es otro error. */
export function pinErrorResponse(
  error: unknown,
  scope: string,
  messages: { locked: (minutes: number) => string; invalid: (remaining: number) => string },
): NextResponse | null {
  if (error instanceof PanelPinLockedError) {
    const { retryAfterSeconds } = error;
    return jsonError(
      429,
      "pin_locked",
      messages.locked(Math.ceil(retryAfterSeconds / 60)),
      { retryAfterSeconds },
      { "Retry-After": String(retryAfterSeconds) },
    );
  }
  if (error instanceof InvalidApprovalPinError) {
    const { remainingAttempts } = error;
    return jsonError(403, "invalid_pin", messages.invalid(remainingAttempts), {
      remainingAttempts,
    });
  }
  if (error instanceof ApprovalPinNotConfiguredError) {
    console.error(`[${scope}] ${error.message}`);
    return jsonError(503, "service_unavailable", PANEL_API_MESSAGES.pinNotConfigured);
  }
  return null;
}
