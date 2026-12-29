import type {
  Contract,
  ContractStatus,
  Customer,
  Program,
  TransferApproval,
} from "@/generated/prisma/client";
import { ApprovalPinNotConfiguredError, verifyApprovalPin } from "@/lib/approval-pin";
import { getConfig } from "@/lib/config";
import { hashToken, isWellFormedToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";

import { recordAudit } from "./audit.service";
import { effectiveContractStatus } from "./contract.service";
import {
  ContractNotPendingError,
  InvalidApprovalPinError,
  TransferLinkUnavailableError,
  type TransferLinkProblem,
} from "./errors";
import {
  isUnpaid,
  notifyTransferPaid,
  settleTransfer,
  type SettledTransfer,
} from "./transfer-settlement.service";
import { formatContractAmount, type RequestContext } from "./transfer.service";

/**
 * Enlaces de confirmación de los correos anteriores a la Fase 14 (RF-11, RF-12, RN-04, RN-05,
 * DECISIONS A5, A7, A49). La app ya no los crea: las transferencias se confirman en el panel
 * (`panel-transfers.service`). Los que se enviaron siguen funcionando hasta que vencen, a los 7 días.
 *
 * - `getTransferApprovalView`: lo que muestra `GET /transfer/confirm/[token]`. Solo lectura: no
 *   toca el token ni el contrato (un escáner de correo que abra el enlace no cambia nada).
 * - `confirmTransfer`: `POST /api/transfers/confirm` con `{ token, pin }`. Es la única acción: no
 *   existe `reject`.
 *
 * Cada intento de PIN sobre un enlace se cuenta con un compare-and-set ANTES de comparar el PIN
 * (como los OTP, DECISIONS A16): con solicitudes simultáneas nunca se prueban más de 5 PIN por
 * enlace. Si el PIN es correcto, ese intento se descuenta al aprobar, así que `pinAttempts` sigue
 * siendo el número de PIN incorrectos.
 */

export const TRANSFER_APPROVAL_MAX_PIN_ATTEMPTS = 5;
export const TRANSFER_METHOD_LABEL = "Transferencia bancaria";

type ApprovalWithContract = TransferApproval & {
  contract: Contract & { customer: Customer; program: Program };
};

/** Estado del enlace según SDD §5.3: válido solo sin usar, sin invalidar, vigente y con < 5 fallos. */
export function approvalLinkState(
  approval: Pick<TransferApproval, "usedAt" | "invalidatedAt" | "expiresAt" | "pinAttempts">,
  now: Date = new Date(),
): "valid" | Exclude<TransferLinkProblem, "not_found"> {
  if (approval.usedAt) return "used";
  if (approval.invalidatedAt || approval.pinAttempts >= TRANSFER_APPROVAL_MAX_PIN_ATTEMPTS) {
    return "invalidated";
  }
  if (approval.expiresAt.getTime() <= now.getTime()) return "expired";
  return "valid";
}

async function findApproval(token: string, db: Db): Promise<ApprovalWithContract | null> {
  if (!isWellFormedToken(token)) return null;
  return db.transferApproval.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { contract: { include: { customer: true, program: true } } },
  });
}

// ─── Vista del enlace (solo lectura) ────────────────────────────────────────

export type TransferApprovalDetails = {
  reference: string;
  customerName: string;
  customerEmail: string;
  programName: string;
  /** Importe ya formateado (p. ej. "$1,200 MXN"). */
  amount: string;
  method: string;
  status: ContractStatus;
  createdAt: Date;
};

export type TransferApprovalView =
  | { state: "not_found" }
  | {
      state: "valid";
      details: TransferApprovalDetails;
      expiresAt: Date;
      remainingAttempts: number;
    }
  | {
      state: "used";
      reference: string;
      usedAt: Date;
      serviceStartDate: Date | null;
      serviceEndDate: Date | null;
    }
  /** El enlace expiró o se invalidó. `unpaid` si el contrato todavía se puede confirmar en el panel. */
  | { state: "expired" | "invalidated"; reference: string; unpaid: boolean }
  /** El enlace sería válido, pero el contrato ya no está pendiente (no debería ocurrir). */
  | { state: "contract_not_pending"; reference: string; status: ContractStatus };

/**
 * Lo que ve Ferro al abrir el enlace. Solo lee: no modifica el token ni el contrato. Los datos del
 * cliente solo se muestran con un enlace válido; con uno expirado, usado o invalidado solo se
 * muestra la referencia.
 */
export async function getTransferApprovalView(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<TransferApprovalView> {
  const approval = await findApproval(token, db);
  if (!approval) return { state: "not_found" };
  const { contract } = approval;
  const state = approvalLinkState(approval, now);

  if (state === "used") {
    return {
      state,
      reference: contract.reference,
      usedAt: approval.usedAt!,
      serviceStartDate: contract.serviceStartDate,
      serviceEndDate: contract.serviceEndDate,
    };
  }
  if (state !== "valid") {
    return {
      state,
      reference: contract.reference,
      unpaid: isUnpaid(contract.status),
    };
  }
  if (!isUnpaid(contract.status)) {
    return {
      state: "contract_not_pending",
      reference: contract.reference,
      status: effectiveContractStatus(contract, now),
    };
  }
  return {
    state: "valid",
    details: {
      reference: contract.reference,
      customerName: contract.customer.fullName,
      customerEmail: contract.customer.email,
      programName: contract.program.name,
      amount: formatContractAmount(contract),
      method: TRANSFER_METHOD_LABEL,
      status: effectiveContractStatus(contract, now),
      createdAt: contract.createdAt,
    },
    expiresAt: approval.expiresAt,
    remainingAttempts: TRANSFER_APPROVAL_MAX_PIN_ATTEMPTS - approval.pinAttempts,
  };
}

// ─── Confirmación ───────────────────────────────────────────────────────────

export type ConfirmTransferInput = { token: string; pin: string };

/** Vuelve a leer el enlace para explicar por qué una operación atómica no lo pudo usar. */
async function unavailableError(
  approvalId: string,
  db: Db,
  now: Date,
): Promise<TransferLinkUnavailableError | ContractNotPendingError> {
  const fresh = await db.transferApproval.findUnique({
    where: { id: approvalId },
    include: { contract: true },
  });
  if (!fresh) return new TransferLinkUnavailableError("not_found");
  const state = approvalLinkState(fresh, now);
  if (state === "valid") {
    return new ContractNotPendingError(fresh.contract.reference, fresh.contract.status);
  }
  return new TransferLinkUnavailableError(state, fresh.contract.reference);
}

/**
 * Cuenta un intento de PIN sobre el enlace si sigue válido. Devuelve el nuevo número de intentos,
 * o `null` si el enlace ya no se puede usar.
 */
async function reservePinAttempt(approvalId: string, db: Db, now: Date): Promise<number | null> {
  const rows = await db.$queryRaw<Array<{ pinAttempts: number }>>`
    UPDATE "transfer_approvals" SET "pinAttempts" = "pinAttempts" + 1
    WHERE "id" = ${approvalId}::uuid AND "usedAt" IS NULL AND "invalidatedAt" IS NULL
      AND "expiresAt" > ${now} AND "pinAttempts" < ${TRANSFER_APPROVAL_MAX_PIN_ATTEMPTS}
    RETURNING "pinAttempts"`;
  return rows[0]?.pinAttempts ?? null;
}

/**
 * Confirma una transferencia (RF-12, SDD §7.6):
 * 1. Valida el token (hash, sin usar, sin invalidar, vigente) y que el contrato siga sin pagar:
 *    pendiente o vencido (pago tardío, DECISIONS A20).
 * 2. Cuenta el intento y verifica el PIN. Si es incorrecto, lo registra en la auditoría; al quinto
 *    error invalida el enlace. El contrato sigue en `pending_payment` (RF-20).
 * 3. En una sola transacción: marca el enlace como usado (`approvedBy = "ferro"`) y registra el pago
 *    (`settleTransfer`).
 * 4. Después envía los correos (`notifyTransferPaid`).
 */
export async function confirmTransfer(
  input: ConfirmTransferInput,
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<SettledTransfer> {
  if (!pinHash) throw new ApprovalPinNotConfiguredError();

  const approval = await findApproval(input.token, db);
  if (!approval) throw new TransferLinkUnavailableError("not_found");
  const { contract } = approval;
  const state = approvalLinkState(approval, now);
  if (state !== "valid") throw new TransferLinkUnavailableError(state, contract.reference);
  if (!isUnpaid(contract.status)) {
    throw new ContractNotPendingError(contract.reference, contract.status);
  }

  const attempts = await reservePinAttempt(approval.id, db, now);
  if (attempts === null) throw await unavailableError(approval.id, db, now);

  if (!(await verifyApprovalPin(input.pin, pinHash))) {
    const remaining = TRANSFER_APPROVAL_MAX_PIN_ATTEMPTS - attempts;
    await db.$transaction(async (tx) => {
      if (remaining <= 0) {
        await tx.transferApproval.updateMany({
          where: { id: approval.id, usedAt: null, invalidatedAt: null },
          data: { invalidatedAt: now },
        });
      }
      await recordAudit(
        {
          action: "transfer.pin_failed",
          actor: "system",
          entityType: "TransferApproval",
          entityId: approval.id,
          ip: context.ip,
          userAgent: context.userAgent,
          metadata: {
            reference: contract.reference,
            failedAttempts: attempts,
            linkInvalidated: remaining <= 0,
          },
        },
        tx,
      );
    });
    throw new InvalidApprovalPinError(Math.max(0, remaining));
  }

  const result = await db.$transaction(async (tx) => {
    // Mismo orden de bloqueo que el panel (contrato → enlace) para no provocar un deadlock.
    const locked = await tx.$queryRaw<Array<{ status: ContractStatus }>>`
      SELECT "status" FROM "contracts" WHERE "id" = ${contract.id}::uuid FOR UPDATE`;
    const lockedStatus = locked[0]?.status;
    const { count } = await tx.transferApproval.updateMany({
      where: { id: approval.id, usedAt: null, invalidatedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now, approvedBy: "ferro", pinAttempts: { decrement: 1 } },
    });
    if (count === 0) throw await unavailableError(approval.id, tx, now);
    if (!lockedStatus || !isUnpaid(lockedStatus)) {
      throw new ContractNotPendingError(contract.reference, lockedStatus ?? "unknown");
    }
    return settleTransfer(contract, lockedStatus, tx, now, context, { approvalId: approval.id });
  });
  await notifyTransferPaid(result, db);
  return result;
}
