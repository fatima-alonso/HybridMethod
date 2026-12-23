import type {
  Contract,
  ContractStatus,
  Customer,
  Payment,
  Prisma,
  Program,
} from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

import { recordAudit } from "./audit.service";
import { effectiveContractStatus, markContractPaid } from "./contract.service";
import { sendPaidNotifications } from "./payment-notifications.service";
import { recordSucceededPayment } from "./payment.service";
import {
  createServicePeriod,
  nextOneMonthPeriod,
  type NewServicePeriod,
} from "./service-period.service";
import type { RequestContext } from "./transfer.service";

/**
 * Lo que pasa cuando Ferro confirma una transferencia (RF-12, SDD §7.6), igual desde el panel que
 * desde un enlace de los correos anteriores a la Fase 14. Quien llama ya comprobó el PIN.
 */

/** Pendiente, o vencida (pago tardío: si llegó el dinero, se respeta, DECISIONS A20). */
export type UnpaidStatus = Extract<ContractStatus, "pending_payment" | "expired">;

export function isUnpaid(status: ContractStatus): status is UnpaidStatus {
  return status === "pending_payment" || status === "expired";
}

export type SettledTransfer = {
  contract: Contract;
  payment: Payment;
  servicePeriod: NewServicePeriod;
  customer: Customer;
  program: Program;
  /** `true` si el contrato ya había vencido (pago tardío, DECISIONS A20). */
  paidAfterExpiry: boolean;
};

/**
 * Registra el pago dentro de la transacción de quien llama, que ya bloqueó el contrato y leyó su
 * estado: crea el Payment y el ServicePeriod (un mes desde la confirmación, o desde que termine el
 * mes vigente), pasa el contrato a `active` (o `scheduled`) y escribe la auditoría con IP y
 * user-agent (DECISIONS A19, A20, A23). El importe sale del contrato.
 */
export async function settleTransfer(
  contract: Contract & { customer: Customer; program: Program },
  lockedStatus: UnpaidStatus,
  tx: Prisma.TransactionClient,
  now: Date,
  context: RequestContext,
  origin: { approvalId: string } | { source: "panel" },
): Promise<SettledTransfer> {
  // Vencido en la BD, o pendiente con 7 días sin actividad que el cron todavía no venció.
  const paidAfterExpiry =
    effectiveContractStatus({ ...contract, status: lockedStatus }, now) === "expired";

  const period = await nextOneMonthPeriod(contract, now, tx);
  const paid = await markContractPaid(contract.id, period, tx, now, { from: lockedStatus });
  const payment = await recordSucceededPayment(paid, "transfer", tx, now);
  const servicePeriod = await createServicePeriod(
    { contract: paid, payment, paidAt: now, ...period },
    tx,
  );
  const entry = {
    actor: "ferro",
    entityType: "Contract",
    entityId: contract.id,
    ip: context.ip,
    userAgent: context.userAgent,
  } as const;
  await recordAudit(
    {
      ...entry,
      action: "transfer.approved",
      metadata: {
        reference: contract.reference,
        ...origin,
        paymentId: payment.id,
        servicePeriodId: servicePeriod.id,
        amount: payment.amount.toFixed(2),
        currency: payment.currency,
        status: paid.status,
        serviceStartDate: period.serviceStartDate.toISOString(),
        serviceEndDate: period.serviceEndDate.toISOString(),
      },
    },
    tx,
  );
  if (paidAfterExpiry) {
    await recordAudit(
      {
        ...entry,
        action: "contract.paid_after_expiry",
        metadata: { reference: contract.reference, method: "transfer" },
      },
      tx,
    );
  }
  const { customer, program } = contract;
  return { contract: paid, payment, servicePeriod, customer, program, paidAfterExpiry };
}

/**
 * Después de la transacción: Transfer Confirmed y Welcome al cliente y Payment Received a Ferro. Un
 * fallo de correo se registra y nunca revierte el pago.
 */
export async function notifyTransferPaid(
  settled: SettledTransfer,
  db: ReturnType<typeof getPrisma>,
): Promise<void> {
  await sendPaidNotifications(
    {
      contract: settled.contract,
      customer: settled.customer,
      program: settled.program,
      servicePeriod: settled.servicePeriod,
      method: "transfer",
      amount: settled.payment.amount.toFixed(2) as `${number}`,
      currency: settled.payment.currency,
      failureAuditAction: "transfer.notification_failed",
    },
    db,
  );
}
