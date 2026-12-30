import type { Contract, Customer, Program } from "@/generated/prisma/client";
import { getConfig } from "@/lib/config";
import { getPrisma, type Db } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import type { CustomerDataInput } from "@/lib/validations";
import { formatPrice } from "@/utils/format";
import { PANEL_TRANSFERS_PATH } from "@/utils/panel-links";

import { recordAudit } from "./audit.service";
import {
  resolveContractRequest,
  type ContractRequestOutcome,
  type PendingAction,
} from "./contract-request.service";
import { expireCheckoutSessionQuietly } from "./checkout.service";
import { detachCheckoutSession } from "./contract.service";
import { upsertVerifiedCustomer } from "./customer.service";
import { sendTransferPendingEmail } from "./email.service";
import { PendingNotTransferError } from "./errors";
import { assertPlace, closeWaitlistEntry, lockPlaces } from "./places.service";
import { advanceWaitlistQuietly } from "./waitlist.service";

/**
 * Transferencias bancarias (RF-09, SDD §7.6, §8.4).
 *
 * Crear la contratación por transferencia (cliente + contrato `pending_payment` + referencia) y
 * avisarle a Ferro por correo, con un enlace al panel. Ahí la confirma con su PIN
 * (`panel-transfers.service`, Fase 14, DECISIONS A49).
 */

export type TransferRequestInput = {
  /** Correo verificado, tomado de la sesión de verificación (nunca del body). */
  verifiedEmail: string;
  fullName: string;
  /** WhatsApp ya en E.164. */
  whatsapp: string;
  programSlug: string;
  /** Respuesta a "¿continuar con tu registro pendiente o cambiarlo?" (DECISIONS A20). */
  pendingAction?: PendingAction;
};

export type RequestContext = { ip?: string | null; userAgent?: string | null };

export type TransferRequestResult = {
  contract: Contract;
  program: Program;
  customer: Customer;
  outcome: ContractRequestOutcome;
  /** `true` si se creó un contrato nuevo. */
  created: boolean;
};

/**
 * Contratación por transferencia (RF-09, SDD §7.6), con las reglas de SDD §7.3 (DECISIONS A20):
 * 1. En una transacción con el candado del cupo y el del cliente: crea o actualiza el cliente (A4),
 *    comprueba que haya lugar (si no, lanza `NoPlaceError` y no guarda nada; Fase 17, A53) y resuelve
 *    la contratación (`resolveContractRequest`): contrato nuevo, pendiente reutilizado, retomado o
 *    cambiado, y escribe la auditoría.
 * 2. Después, si es nuevo o cambió, envía Transfer Pending a Ferro. Si el correo falla, la
 *    contratación se conserva, se registra el fallo y Ferro la ve igual en el panel.
 *
 * Un pendiente reutilizado no reenvía el correo (así un doble envío no duplica nada, A16). Lanza `PendingContractExistsError`,
 * `SubscriptionActiveError` o `ActivePeriodError` según las reglas.
 *
 * Quien llama debe haber validado la sesión de verificación (RN-12).
 */
export async function requestTransfer(
  input: TransferRequestInput,
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<TransferRequestResult> {
  const customerData: CustomerDataInput = {
    fullName: input.fullName,
    email: input.verifiedEmail,
    whatsapp: input.whatsapp,
  };

  // Antes que nadie nuevo, los lugares libres son de quienes esperan.
  await advanceWaitlistQuietly(db, now);
  const result = await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const customer = await upsertVerifiedCustomer(customerData, tx);
    // Serializa las solicitudes del mismo cliente (un solo pendiente, sin duplicados).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${customer.id}, 0))`;
    await assertPlace(customer.id, tx, now);

    const resolved = await resolveContractRequest(
      {
        customerId: customer.id,
        programSlug: input.programSlug,
        paymentType: "transfer",
        pendingAction: input.pendingAction,
      },
      tx,
      now,
      context,
    );
    const { contract, program, outcome } = resolved;
    if (contract.paymentType !== "transfer") {
      // Retomó un pendiente de pago con tarjeta: no se puede pagar por transferencia (Fase 5).
      throw new PendingNotTransferError(contract.reference);
    }

    // Desde aquí el lugar lo ocupa la transferencia, hasta que se confirma o vence (A53).
    await closeWaitlistEntry(customer.id, "joined", tx, now);

    // Si el pendiente era de pago con tarjeta, su sesión de Checkout ya no corresponde (A20).
    let staleSessionId: string | null = null;
    if (outcome === "changed" && contract.stripeCheckoutSessionId) {
      staleSessionId = contract.stripeCheckoutSessionId;
      await detachCheckoutSession(contract.id, staleSessionId, tx);
    }

    if (outcome === "changed") {
      // Un enlace de confirmación enviado antes de la Fase 14 ya no corresponde (DECISIONS A20).
      await tx.transferApproval.updateMany({
        where: { contractId: contract.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: now },
      });
    }
    if (outcome === "created") {
      await recordAudit(
        {
          action: "transfer.requested",
          actor: `customer:${customer.id}`,
          entityType: "Contract",
          entityId: contract.id,
          ip: context.ip,
          userAgent: context.userAgent,
          metadata: { reference: contract.reference, program: program.slug },
        },
        tx,
      );
    }
    return { customer, contract, program, outcome, staleSessionId };
  });

  const { customer, contract, program, outcome, staleSessionId } = result;
  const stripe = staleSessionId ? getStripe() : null;
  if (stripe && staleSessionId) {
    await expireCheckoutSessionQuietly(stripe, staleSessionId, contract.reference);
  }
  if (outcome === "created" || outcome === "changed") {
    await notifyFerro(customer, contract, program, db);
  }
  return { customer, contract, program, outcome, created: outcome === "created" };
}

/** Importe del contrato formateado, sin pasar por `float`. */
export function formatContractAmount(contract: Pick<Contract, "amount" | "currency">): string {
  return formatPrice(contract.amount.toFixed(2) as `${number}`, contract.currency);
}

/** Transfer Pending a Ferro, con el enlace al panel. Si falla, se registra: la contratación sigue. */
async function notifyFerro(
  customer: Customer,
  contract: Contract,
  program: Program,
  db: Db,
): Promise<void> {
  try {
    await sendTransferPendingEmail({
      reference: contract.reference,
      customerName: customer.fullName,
      customerEmail: customer.email,
      customerWhatsapp: customer.whatsapp,
      programName: program.name,
      amount: formatContractAmount(contract),
      panelUrl: `${getConfig().APP_URL}${PANEL_TRANSFERS_PATH}`,
    });
  } catch (error) {
    console.error(
      `[transfer] No se pudo enviar Transfer Pending para ${contract.reference}:`,
      error instanceof Error ? error.name : "error desconocido",
    );
    await recordAudit(
      {
        action: "transfer.notification_failed",
        actor: "system",
        entityType: "Contract",
        entityId: contract.id,
        metadata: { reference: contract.reference, email: "transfer_pending" },
      },
      db,
    ).catch(() => undefined);
  }
}
