import { ApprovalPinNotConfiguredError, verifyApprovalPin } from "@/lib/approval-pin";
import type { Db } from "@/lib/prisma";
import { clearAttempts, reserveAttempt, type RateLimitRule } from "@/lib/rate-limit";

import { recordAudit, type AuditEntry } from "./audit.service";
import { InvalidApprovalPinError, PanelPinLockedError } from "./errors";
import type { RequestContext } from "./transfer.service";

/** A quién se le cuentan los PIN: solo hay un Ferro, así que el bloqueo es para todo el panel. */
const PIN_SUBJECT = "ferro";

/**
 * Comprueba el PIN de Ferro en una acción del panel que lo pide aunque haya sesión: enviar un plan
 * (DECISIONS A45), confirmar una transferencia (A49) y cambiar el correo de un cliente (A50). Cada una tiene su propia cuenta (`rule`): al
 * bloquearse una, las otras y el resto del panel siguen igual.
 *
 * Cada intento se cuenta antes de comparar, así que con solicitudes simultáneas nunca se prueban más
 * de `rule.limit`; uno correcto borra la cuenta.
 */
export async function assertPanelPin(
  input: {
    pin: string;
    pinHash: string | undefined;
    rule: RateLimitRule;
    /** Entrada de la bitácora para un PIN incorrecto. */
    audit: Pick<AuditEntry, "action" | "entityType" | "entityId" | "metadata">;
  },
  context: RequestContext,
  db: Db,
  now: Date,
): Promise<void> {
  const { rule, audit } = input;
  if (!input.pinHash) throw new ApprovalPinNotConfiguredError();
  const attempt = await reserveAttempt(rule, PIN_SUBJECT, db, now);
  if (!attempt.allowed) throw new PanelPinLockedError(attempt.retryAfterSeconds);
  if (await verifyApprovalPin(input.pin, input.pinHash)) {
    await clearAttempts(rule, PIN_SUBJECT, db);
    return;
  }
  const locked = attempt.remaining === 0;
  await recordAudit(
    {
      ...audit,
      actor: "system",
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { ...audit.metadata, failedAttempts: rule.limit - attempt.remaining, locked },
    },
    db,
  );
  throw locked
    ? new PanelPinLockedError(rule.windowMs / 1000)
    : new InvalidApprovalPinError(attempt.remaining);
}
