import type { PlanBlock, Prisma } from "@/generated/prisma/client";
import { hashToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";
import {
  businessDate,
  dateStringToDbDate,
  dbDateToDateString,
  type DateString,
} from "@/utils/business-calendar";
import { planBlockDates, planNoticeDate } from "@/utils/plan-block";

import { recordAudit } from "./audit.service";
import {
  DeliveryLinkUnavailableError,
  InvalidDeliveryDateError,
  NotFoundError,
  StalePlanBlockError,
} from "./errors";
import { formatContractAmount, type RequestContext } from "./transfer.service";
import { isWellFormedToken } from "./transfer-approval.service";

/**
 * Entregas del plan por bloques (RF-23, RN-07, SDD §7.8, DECISIONS A19, A44). Cada entrega es un
 * PlanBlock: día de entrega, duración en semanas y los días que cubre. Es un dato de referencia:
 * no cambia estados, periodos ni cobros, y no envía correos (el envío del PDF está en
 * `plan-email.service`). Sin PIN.
 *
 * - `getDeliveryView`: lo que muestra `GET /plan/entrega/[token]`. Solo lectura (los filtros de
 *   correo abren los enlaces solos; si el GET registrara algo, quedaría la fecha equivocada).
 * - `confirmDelivery`: el botón del correo de compra. Una entrega por mes pagado.
 * - `recordDeliveryFromPanel`, `correctDelivery` y `removeDelivery`: la ficha del cliente.
 *
 * Toda escritura bloquea la fila del cliente: sus bloques se encadenan (uno empieza cuando termina
 * el anterior), así que dos cambios a la vez se aplican uno después del otro.
 */

export type DeliveryDetails = {
  customerName: string;
  programName: string;
  reference: string;
  amount: string;
  paidAt: Date;
  startDate: Date;
  endDate: Date;
};

/** Fechas permitidas para la entrega (zona del negocio), las dos inclusive. */
export type DeliveryDateRange = { minDate: DateString; maxDate: DateString };

/** Un bloque con sus fechas como texto. Sin duración (`weeks`), no se sabe cuándo termina. */
export type PlanBlockSummary = {
  deliveredOn: DateString;
  weeks: number | null;
  startsOn: DateString;
  endsOn: DateString | null;
  noticeOn: DateString | null;
};

export type DeliveryView =
  | { state: "not_found" }
  | { state: "expired" }
  | { state: "delivered"; block: PlanBlockSummary; details: DeliveryDetails }
  | {
      state: "valid";
      details: DeliveryDetails;
      range: DeliveryDateRange;
      /** Fin del bloque anterior, para calcular los días del nuevo antes de guardar. */
      previousEndsOn: DateString | null;
    };

/** Bloques que cuentan (sin los quitados), del más reciente al más antiguo. */
export const LIVE_BLOCKS = {
  where: { removedAt: null },
  orderBy: [{ deliveredOn: "desc" }, { recordedAt: "desc" }, { id: "desc" }],
} satisfies Prisma.PlanBlockFindManyArgs;

export function summarizePlanBlock(
  block: Pick<PlanBlock, "deliveredOn" | "weeks" | "startsOn" | "endsOn">,
): PlanBlockSummary {
  const endsOn = block.endsOn ? dbDateToDateString(block.endsOn) : null;
  return {
    deliveredOn: dbDateToDateString(block.deliveredOn),
    weeks: block.weeks,
    startsOn: dbDateToDateString(block.startsOn),
    endsOn,
    noticeOn: endsOn ? planNoticeDate(endsOn) : null,
  };
}

/**
 * Fechas permitidas: del día del pago (o de la entrega del bloque anterior, si es posterior: los
 * bloques van en orden) a hoy.
 */
export function deliveryDateRange(
  paidAt: Date,
  previousDeliveredOn: DateString | null,
  now: Date = new Date(),
): DeliveryDateRange {
  const today = businessDate(now);
  const paidDay = businessDate(paidAt);
  const minDate =
    previousDeliveredOn && previousDeliveredOn > paidDay ? previousDeliveredOn : paidDay;
  // Si por diferencia de relojes "hoy" quedara antes del pago, se permite el día del pago.
  return { minDate, maxDate: today < minDate ? minDate : today };
}

function assertDeliveryDate(
  deliveredOn: DateString,
  paidAt: Date,
  previousDeliveredOn: DateString | null,
  now: Date,
): void {
  const { minDate, maxDate } = deliveryDateRange(paidAt, previousDeliveredOn, now);
  if (deliveredOn > maxDate) throw new InvalidDeliveryDateError("future");
  if (deliveredOn < businessDate(paidAt)) throw new InvalidDeliveryDateError("before_payment");
  if (deliveredOn < minDate) throw new InvalidDeliveryDateError("before_previous");
}

// ─── Botón del correo de compra ─────────────────────────────────────────────

async function findLink(token: string, db: Db) {
  if (!isWellFormedToken(token)) return null;
  return db.planDeliveryLink.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      servicePeriod: {
        include: {
          program: true,
          contract: {
            include: { customer: { include: { planBlocks: { ...LIVE_BLOCKS } } } },
          },
        },
      },
    },
  });
}

/**
 * Lo que ve Ferro al abrir un botón. Si ese mes ya tiene una entrega (con este botón, con otro o
 * desde el panel), la muestra aunque el botón haya vencido.
 */
export async function getDeliveryView(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<DeliveryView> {
  const link = await findLink(token, db);
  if (!link) return { state: "not_found" };
  const period = link.servicePeriod;
  const { customer } = period.contract;
  const details: DeliveryDetails = {
    customerName: customer.fullName,
    programName: period.program.name,
    reference: period.contract.reference,
    amount: formatContractAmount(period.contract),
    paidAt: period.paidAt,
    startDate: period.startDate,
    endDate: period.endDate,
  };
  const recorded = customer.planBlocks.find((block) => block.servicePeriodId === period.id);
  if (recorded) return { state: "delivered", block: summarizePlanBlock(recorded), details };
  if (link.expiresAt.getTime() <= now.getTime()) return { state: "expired" };
  const latest = customer.planBlocks[0] ? summarizePlanBlock(customer.planBlocks[0]) : null;
  return {
    state: "valid",
    details,
    range: deliveryDateRange(period.paidAt, latest?.deliveredOn ?? null, now),
    previousEndsOn: latest?.endsOn ?? null,
  };
}

export type DeliveryInput = { deliveredOn: DateString; weeks: number };

export type ConfirmDeliveryResult = PlanBlockSummary & {
  /** `true` si ese mes ya tenía una entrega: no se cambió nada. */
  alreadyRecorded: boolean;
};

/**
 * Registra la entrega de un mes con el botón del correo (SDD §7.8). Si el mes ya tiene una, la
 * devuelve sin cambiar nada (también si se registró al mismo tiempo desde otro lado).
 */
export async function confirmDelivery(
  input: DeliveryInput & { token: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<ConfirmDeliveryResult> {
  const link = await findLink(input.token, db);
  if (!link) throw new DeliveryLinkUnavailableError("not_found");
  const period = link.servicePeriod;

  return db.$transaction(async (tx) => {
    const blocks = await lockCustomerBlocks(period.contract.customerId, tx);
    const recorded = blocks.find((block) => block.servicePeriodId === period.id);
    if (recorded) return { ...summarizePlanBlock(recorded), alreadyRecorded: true };
    if (link.expiresAt.getTime() <= now.getTime()) {
      throw new DeliveryLinkUnavailableError("expired");
    }
    const previous = blocks[0] ? summarizePlanBlock(blocks[0]) : null;
    assertDeliveryDate(input.deliveredOn, period.paidAt, previous?.deliveredOn ?? null, now);

    const block = await createBlock(
      {
        ...input,
        customerId: period.contract.customerId,
        period: { ...period, reference: period.contract.reference },
        previousEndsOn: previous?.endsOn ?? null,
        source: "email_link",
      },
      context,
      tx,
      now,
    );
    await tx.planDeliveryLink.update({ where: { id: link.id }, data: { usedAt: now } });
    return { ...summarizePlanBlock(block), alreadyRecorded: false };
  });
}

// ─── Panel (Fases 9 y 10) ───────────────────────────────────────────────────

/**
 * Registra una entrega desde la ficha del cliente. `latestBlockId` es el bloque más reciente que
 * veía Ferro: si ya hay otro (doble clic, otra pestaña, el botón del correo), no registra nada.
 * `onRecorded` corre en la misma transacción (lo usa el envío del plan).
 */
export async function recordDeliveryFromPanel(
  input: DeliveryInput & { customerId: string; latestBlockId: string | null },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  onRecorded?: (block: PlanBlock, tx: Prisma.TransactionClient) => Promise<void>,
): Promise<PlanBlockSummary> {
  return db.$transaction(async (tx) => {
    const blocks = await lockCustomerBlocks(input.customerId, tx);
    const periods = await paidPeriods(input.customerId, tx);
    if (!periods[0]) throw new NotFoundError("Customer", input.customerId);
    if ((blocks[0]?.id ?? null) !== input.latestBlockId) throw new StalePlanBlockError();
    const previous = blocks[0] ? summarizePlanBlock(blocks[0]) : null;
    assertDeliveryDate(input.deliveredOn, firstPaidAt(periods), previous?.deliveredOn ?? null, now);

    const block = await createBlock(
      {
        ...input,
        period: periodOn(periods, input.deliveredOn),
        previousEndsOn: previous?.endsOn ?? null,
        source: "panel",
      },
      context,
      tx,
      now,
    );
    await onRecorded?.(block, tx);
    return summarizePlanBlock(block);
  });
}

/**
 * "Corregir entrega": cambia la fecha o la duración del bloque más reciente y vuelve a calcular
 * sus días. También completa la duración de las entregas anteriores a la Fase 10.
 */
export async function correctDelivery(
  input: DeliveryInput & { blockId: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<PlanBlockSummary> {
  return withLatestBlock(input.blockId, db, async (tx, current, previousBlock) => {
    const periods = await paidPeriods(current.customerId, tx);
    const before = summarizePlanBlock(current);
    if (before.deliveredOn === input.deliveredOn && before.weeks === input.weeks) return before;

    const previous = previousBlock ? summarizePlanBlock(previousBlock) : null;
    assertDeliveryDate(input.deliveredOn, firstPaidAt(periods), previous?.deliveredOn ?? null, now);
    const dates = planBlockDates(input.deliveredOn, input.weeks, previous?.endsOn ?? null);
    // Otra fecha puede caer en otro mes pagado, con otro programa.
    const period =
      before.deliveredOn === input.deliveredOn
        ? periods.find((p) => p.id === current.servicePeriodId)!
        : periodOn(periods, input.deliveredOn);
    const updated = await tx.planBlock.update({
      where: { id: current.id },
      data: {
        deliveredOn: dateStringToDbDate(input.deliveredOn),
        weeks: input.weeks,
        startsOn: dateStringToDbDate(dates.startsOn),
        endsOn: dateStringToDbDate(dates.endsOn),
        servicePeriodId: period.id,
        programId: period.programId,
        correctedAt: now,
      },
    });
    const after = summarizePlanBlock(updated);
    await auditBlock(
      "plan.corrected",
      current.id,
      { reference: period.reference, before: auditDates(before), after: auditDates(after) },
      context,
      tx,
    );
    return after;
  });
}

/**
 * "Quitar este registro": el bloque más reciente deja de contar (se conserva en la BD con
 * `removedAt`) y el anterior vuelve a ser el más reciente.
 */
export async function removeDelivery(
  input: { blockId: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  await withLatestBlock(input.blockId, db, async (tx, current) => {
    await tx.planBlock.update({ where: { id: current.id }, data: { removedAt: now } });
    const { contract } = await tx.servicePeriod.findUniqueOrThrow({
      where: { id: current.servicePeriodId },
      select: { contract: { select: { reference: true } } },
    });
    await auditBlock(
      "plan.removed",
      current.id,
      { reference: contract.reference, ...auditDates(summarizePlanBlock(current)) },
      context,
      tx,
    );
  });
}

// ─── Piezas comunes ─────────────────────────────────────────────────────────

/** Bloquea la fila del cliente y devuelve sus bloques vigentes, el más reciente primero. */
async function lockCustomerBlocks(
  customerId: string,
  tx: Prisma.TransactionClient,
): Promise<PlanBlock[]> {
  await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
  return tx.planBlock.findMany({
    ...LIVE_BLOCKS,
    where: { ...LIVE_BLOCKS.where, customerId },
  });
}

/** Ejecuta `change` si el bloque sigue siendo el más reciente de su cliente. */
export async function withLatestBlock<T>(
  blockId: string,
  db: ReturnType<typeof getPrisma>,
  change: (
    tx: Prisma.TransactionClient,
    current: PlanBlock,
    previous: PlanBlock | undefined,
  ) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    const target = await tx.planBlock.findUnique({
      where: { id: blockId },
      select: { customerId: true },
    });
    if (!target) throw new NotFoundError("PlanBlock", blockId);
    const [current, previous] = await lockCustomerBlocks(target.customerId, tx);
    if (current?.id !== blockId) throw new StalePlanBlockError();
    return change(tx, current, previous);
  });
}

type PaidPeriod = {
  id: string;
  programId: string;
  paidAt: Date;
  startDate: Date;
  reference: string;
};

/** Meses pagados del cliente, del que empieza primero al último. */
async function paidPeriods(customerId: string, tx: Prisma.TransactionClient) {
  const periods = await tx.servicePeriod.findMany({
    where: { contract: { customerId } },
    orderBy: { startDate: "asc" },
    select: {
      id: true,
      programId: true,
      paidAt: true,
      startDate: true,
      contract: { select: { reference: true } },
    },
  });
  return periods.map(({ contract, ...period }): PaidPeriod => ({
    ...period,
    reference: contract.reference,
  }));
}

/** Primer pago del cliente: ninguna entrega puede ser anterior. */
export function firstPaidAt(periods: Array<{ paidAt: Date }>): Date {
  return new Date(Math.min(...periods.map((period) => period.paidAt.getTime())));
}

/** Mes pagado al que pertenece una entrega: el último que ya había empezado ese día. */
function periodOn(periods: PaidPeriod[], day: DateString): PaidPeriod {
  return periods.findLast((period) => businessDate(period.startDate) <= day) ?? periods[0]!;
}

async function createBlock(
  input: DeliveryInput & {
    customerId: string;
    period: { id: string; programId: string; reference: string };
    previousEndsOn: DateString | null;
    source: "email_link" | "panel";
  },
  context: RequestContext,
  tx: Prisma.TransactionClient,
  now: Date,
): Promise<PlanBlock> {
  const { period } = input;
  const dates = planBlockDates(input.deliveredOn, input.weeks, input.previousEndsOn);
  const block = await tx.planBlock.create({
    data: {
      customerId: input.customerId,
      programId: period.programId,
      servicePeriodId: period.id,
      deliveredOn: dateStringToDbDate(input.deliveredOn),
      weeks: input.weeks,
      startsOn: dateStringToDbDate(dates.startsOn),
      endsOn: dateStringToDbDate(dates.endsOn),
      recordedAt: now,
    },
  });
  await auditBlock(
    "plan.delivered",
    block.id,
    {
      reference: period.reference,
      ...auditDates(summarizePlanBlock(block)),
      source: input.source,
    },
    context,
    tx,
  );
  return block;
}

function auditDates({ deliveredOn, weeks, startsOn, endsOn }: PlanBlockSummary) {
  return { deliveredOn, weeks, startsOn, endsOn };
}

async function auditBlock(
  action: "plan.delivered" | "plan.corrected" | "plan.removed",
  blockId: string,
  metadata: Prisma.InputJsonObject,
  context: RequestContext,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await recordAudit(
    {
      action,
      actor: "ferro",
      entityType: "PlanBlock",
      entityId: blockId,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata,
    },
    tx,
  );
}
