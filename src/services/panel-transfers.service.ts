import type { ContractStatus, Prisma } from "@/generated/prisma/client";
import { getConfig } from "@/lib/config";
import { getPrisma, type Db } from "@/lib/prisma";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { businessDate, dateStringToDbDate } from "@/utils/business-calendar";

import { effectiveContractStatus } from "./contract.service";
import { ContractNotPendingError, NotFoundError, StaleTransferError } from "./errors";
import { assertPanelPin } from "./panel-pin.service";
import {
  isUnpaid,
  notifyTransferPaid,
  settleTransfer,
  type SettledTransfer,
} from "./transfer-settlement.service";
import { formatContractAmount, type RequestContext } from "./transfer.service";

/**
 * Transferencias en el panel de Ferro (Fase 14, RF-11, RF-12, RF-20, DECISIONS B20 b, A49, SDD §7.9).
 *
 * - **Por confirmar**: contratos por transferencia pendientes de pago, el más antiguo primero.
 * - **Vencidas**: 7 días sin actividad y sin pago. Se pueden confirmar si el dinero llegó tarde (A20).
 * - **Confirmadas**: los pagos por transferencia ya registrados. Solo lectura.
 *
 * Confirmar pide el PIN aunque haya sesión. Es la única acción: no existe `reject`.
 */

export const TRANSFER_FILTERS = ["pendientes", "vencidas", "confirmadas"] as const;
export type TransferFilter = (typeof TRANSFER_FILTERS)[number];

export function parseTransferFilter(value: unknown): TransferFilter {
  return TRANSFER_FILTERS.find((filter) => filter === value) ?? "pendientes";
}

/** Vencidas y Confirmadas solo muestran las de los últimos 90 días. */
export const TRANSFER_HISTORY_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export type PanelTransferRow = {
  contractId: string;
  reference: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  /** E.164 (`+52…`). */
  whatsapp: string;
  /** Solo quien ya pagó un mes tiene ficha. */
  hasProfile: boolean;
  programSlug: string;
  programName: string;
  /** Importe con dos decimales, como lo compara `confirmTransferFromPanel`. */
  amount: `${number}`;
  amountLabel: string;
  requestedAt: Date;
  /** Días naturales desde que la pidió. */
  daysWaiting: number;
};

export type PanelConfirmedTransfer = Pick<
  PanelTransferRow,
  "reference" | "customerId" | "customerName" | "customerEmail" | "programName" | "amountLabel"
> & { paymentId: string; paidAt: Date };

export type PanelTransfers = {
  pending: PanelTransferRow[];
  expired: PanelTransferRow[];
  confirmed: PanelConfirmedTransfer[];
};

function historyStart(now: Date): Date {
  return new Date(now.getTime() - TRANSFER_HISTORY_DAYS * DAY_MS);
}

/** Días naturales (zona del negocio) entre dos instantes. */
function calendarDaysBetween(from: Date, to: Date): number {
  const days =
    dateStringToDbDate(businessDate(to)).getTime() -
    dateStringToDbDate(businessDate(from)).getTime();
  return Math.max(0, Math.round(days / DAY_MS));
}

export async function listPanelTransfers(
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<PanelTransfers> {
  const since = historyStart(now);
  const unpaid = await db.contract.findMany({
    where: {
      paymentType: "transfer",
      status: { in: ["pending_payment", "expired"] },
      // Una pendiente vence mucho antes: esto solo deja fuera las vencidas antiguas.
      lastActivityAt: { gte: since },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      program: true,
      customer: {
        include: {
          contracts: { where: { servicePeriods: { some: {} } }, select: { id: true }, take: 1 },
        },
      },
    },
  });
  const payments = await db.payment.findMany({
    where: { method: "transfer", status: "succeeded", paidAt: { gte: since } },
    orderBy: [{ paidAt: "desc" }, { id: "asc" }],
    include: { contract: { include: { customer: true, program: true } } },
  });

  const pending: PanelTransferRow[] = [];
  const expired: PanelTransferRow[] = [];
  for (const contract of unpaid) {
    const { customer, program } = contract;
    const row: PanelTransferRow = {
      contractId: contract.id,
      reference: contract.reference,
      customerId: customer.id,
      customerName: customer.fullName,
      customerEmail: customer.email,
      whatsapp: customer.whatsapp,
      hasProfile: customer.contracts.length > 0,
      programSlug: program.slug,
      programName: program.name,
      amount: contract.amount.toFixed(2) as `${number}`,
      amountLabel: formatContractAmount(contract),
      requestedAt: contract.createdAt,
      daysWaiting: calendarDaysBetween(contract.createdAt, now),
    };
    // Un pendiente con 7 días sin actividad ya venció aunque el cron todavía no lo haya anotado.
    (effectiveContractStatus(contract, now) === "expired" ? expired : pending).push(row);
  }
  return {
    pending,
    expired: expired.reverse(),
    confirmed: payments.map(({ contract, ...payment }) => ({
      paymentId: payment.id,
      reference: contract.reference,
      customerId: contract.customerId,
      customerName: contract.customer.fullName,
      customerEmail: contract.customer.email,
      programName: contract.program.name,
      amountLabel: formatContractAmount(payment),
      paidAt: payment.paidAt!,
    })),
  };
}

/** Cuántas transferencias hay por confirmar (sin las vencidas), para el resumen diario. */
export async function countPendingTransfers(
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const contracts = await db.contract.findMany({
    where: { paymentType: "transfer", status: "pending_payment" },
  });
  return contracts.filter((c) => effectiveContractStatus(c, now) === "pending_payment").length;
}

// ─── Confirmación ───────────────────────────────────────────────────────────

export type ConfirmTransferFromPanelInput = {
  contractId: string;
  /** Lo que Ferro veía en la lista. Solo se compara: nunca fija el programa ni el importe. */
  programSlug: string;
  amount: string;
  pin: string;
};

type LoadedContract = Prisma.ContractGetPayload<{ include: { customer: true; program: true } }>;

async function loadContract(id: string, db: Db): Promise<LoadedContract> {
  const contract = await db.contract.findUnique({
    where: { id },
    include: { customer: true, program: true },
  });
  if (!contract) throw new NotFoundError("Contrato por transferencia", id);
  return contract;
}

/** El contrato sigue sin pagar y es el mismo que Ferro veía; devuelve su estado. */
function assertConfirmable(
  contract: LoadedContract,
  seen: Pick<ConfirmTransferFromPanelInput, "programSlug" | "amount">,
): Extract<ContractStatus, "pending_payment" | "expired"> {
  if (!isUnpaid(contract.status)) {
    throw new ContractNotPendingError(contract.reference, contract.status);
  }
  if (
    contract.paymentType !== "transfer" ||
    contract.program.slug !== seen.programSlug ||
    contract.amount.toFixed(2) !== seen.amount
  ) {
    throw new StaleTransferError(contract.reference);
  }
  return contract.status;
}

/**
 * "Sí, confirmar pago" en el panel (RF-12, SDD §7.9). Quien llama ya validó la sesión.
 *
 * 1. Comprueba que la transferencia siga sin pagar y no haya cambiado (sin gastar un intento de PIN).
 * 2. Comprueba el PIN. Con 5 incorrectos seguidos, las confirmaciones se bloquean 15 minutos.
 * 3. En una transacción, con el contrato bloqueado, repite la comprobación, desactiva los enlaces de
 *    confirmación que queden y registra el pago. Dos confirmaciones a la vez registran un solo pago.
 * 4. Después envía los correos.
 */
export async function confirmTransferFromPanel(
  input: ConfirmTransferFromPanelInput,
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<SettledTransfer> {
  const shown = await loadContract(input.contractId, db);
  assertConfirmable(shown, input);

  await assertPanelPin(
    {
      pin: input.pin,
      pinHash,
      rule: RATE_LIMITS.panelTransferPin,
      audit: {
        action: "transfer.pin_failed",
        entityType: "Contract",
        entityId: shown.id,
        metadata: { reference: shown.reference, source: "panel" },
      },
    },
    context,
    db,
    now,
  );

  const settled = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "contracts" WHERE "id" = ${shown.id}::uuid FOR UPDATE`;
    const contract = await loadContract(shown.id, tx);
    const status = assertConfirmable(contract, input);
    await tx.transferApproval.updateMany({
      where: { contractId: contract.id, usedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
    return settleTransfer(contract, status, tx, now, context, { source: "panel" });
  });
  await notifyTransferPaid(settled, db);
  return settled;
}
