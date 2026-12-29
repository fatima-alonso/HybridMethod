import type {
  ContractStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  SubscriptionStatus,
} from "@/generated/prisma/client";
import { getConfig } from "@/lib/config";
import { getPrisma, type Db } from "@/lib/prisma";
import { businessDate, businessDaysBetween, type DateString } from "@/utils/business-calendar";
import {
  countCustomers,
  DEFAULT_CUSTOMER_FILTER,
  normalizeCustomerQuery,
  selectCustomers,
  type CustomerFilter,
  type CustomerListItem,
} from "@/utils/panel-customer-list";
import { needsPlan, planStatus, planUrgency, type PlanStatus } from "@/utils/plan-block";
import { firstMonthOf, numberCustomerMonths } from "@/utils/service-period";

import {
  deliveryDateRange,
  firstPaidAt,
  LIVE_BLOCKS,
  summarizePlanBlock,
  type DeliveryDateRange,
  type PlanBlockSummary,
} from "./delivery.service";
import {
  currentTests,
  isWaitingForTests,
  summarizeInitialTests,
  type PanelInitialTests,
} from "./initial-tests.service";
import { planEmailStatus, type PlanEmailStatus } from "./plan-email.service";
import { summarizeRenewal, type PanelRenewal } from "./renewal-reminder.service";

/**
 * Clientes en el panel de Ferro (Fase 9, DECISIONS B20 c, A43, A44, SDD §7.9). Solo lectura: lo
 * usan las páginas del panel, que exigen la sesión antes de llamar aquí.
 *
 * Definiciones (B20 c), con "mes pagado" = un ServicePeriod:
 * - **Activo**: tiene un mes pagado vigente (`startDate ≤ ahora < endDate`).
 * - **Inactivo**: pagó alguna vez y hoy no tiene un mes pagado vigente.
 * - **Pendiente de plan**: activo sin ningún bloque de plan, o cuyo último bloque ya terminó o
 *   termina en `PLAN_NOTICE_BUSINESS_DAYS` días hábiles o menos (`utils/plan-block`). También aparece si a su última entrega
 *   le falta la duración. Los pendientes también cuentan como activos.
 * - **Esperando pruebas** (Fase 13, A48): activo al que se le pidieron sus pruebas iniciales y no las
 *   ha enviado. Mientras tanto no está pendiente de plan; sale al enviarlas, al recibir su plan, si
 *   Ferro cancela el enlace o al terminar su mes pagado. También cuenta como activo.
 * - **Todos**: activos e inactivos. Quien nunca pagó (solo verificó su correo o dejó una
 *   transferencia pendiente) no aparece.
 */

export {
  CUSTOMER_FILTERS,
  DEFAULT_CUSTOMER_FILTER,
  parseCustomerFilter,
  type CustomerFilter,
} from "@/utils/panel-customer-list";

export type PanelCustomerRow = CustomerListItem & {
  id: string;
  fullName: string;
  email: string;
  /** E.164 (`+52…`). */
  whatsapp: string;
  active: boolean;
  pendingPlan: boolean;
  /** Programa del mes vigente o, si está inactivo, del último mes pagado. */
  programName: string;
  paymentType: PaymentType;
  /** Fin del mes pagado vigente o del último. */
  coverageEnd: Date;
  /** `coverageEnd` en milisegundos (para ordenar también en el navegador). */
  coverageEndTime: number;
  /** Cómo va su plan; `null` si está inactivo. */
  plan: PlanStatus | null;
};

export type PanelCustomerList = {
  filter: CustomerFilter;
  query: string;
  counts: Record<CustomerFilter, number>;
  rows: PanelCustomerRow[];
};

type PeriodRow = {
  id: string;
  programId: string;
  paidAt: Date;
  startDate: Date;
  endDate: Date;
  program: { name: string };
  contract: { paymentType: PaymentType };
};

/** Mes pagado vigente (el que empezó más tarde, si hubiera dos) o `null`. */
function currentPeriodOf<T extends PeriodRow>(periods: T[], now: Date): T | null {
  const t = now.getTime();
  return (
    periods
      .filter((p) => p.startDate.getTime() <= t && t < p.endDate.getTime())
      .sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0] ?? null
  );
}

/** Día en que empezó la racha de meses pagados sin interrupción que incluye a `current`. */
function coveredSince(periods: PeriodRow[], current: PeriodRow): DateString {
  let since = businessDate(current.startDate);
  const earlier = periods
    .filter((p) => p.startDate.getTime() < current.startDate.getTime())
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  for (const period of earlier) {
    if (businessDate(period.endDate) < since) break;
    since = businessDate(period.startDate);
  }
  return since;
}

/**
 * Desde cuándo toca prepararle el plan: el inicio de su racha de meses pagados o, si se le pidieron
 * pruebas, el día en que las envió.
 */
function planSince(
  periods: PeriodRow[],
  current: PeriodRow,
  tests: { submittedAt: Date | null } | null,
): DateString {
  const since = coveredSince(periods, current);
  const submitted = tests?.submittedAt ? businessDate(tests.submittedAt) : since;
  return submitted > since ? submitted : since;
}

function latestPeriodOf<T extends PeriodRow>(periods: T[]): T | null {
  return [...periods].sort((a, b) => b.endDate.getTime() - a.endDate.getTime())[0] ?? null;
}

export async function listPanelCustomers(
  input: { filter?: CustomerFilter; query?: string } = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<PanelCustomerList> {
  const filter = input.filter ?? DEFAULT_CUSTOMER_FILTER;
  const query = normalizeCustomerQuery(input.query);
  const customers = await db.customer.findMany({
    where: { contracts: { some: { servicePeriods: { some: {} } } } },
    select: {
      id: true,
      fullName: true,
      email: true,
      whatsapp: true,
      planBlocks: { ...LIVE_BLOCKS, take: 1 },
      initialTests: {
        select: { programId: true, createdAt: true, submittedAt: true, cancelledAt: true },
      },
      contracts: {
        select: {
          paymentType: true,
          servicePeriods: {
            select: {
              id: true,
              programId: true,
              paidAt: true,
              startDate: true,
              endDate: true,
              program: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const today = businessDate(now);
  const noticeDays = getConfig().PLAN_NOTICE_BUSINESS_DAYS;
  const all: PanelCustomerRow[] = [];
  for (const customer of customers) {
    const periods = customer.contracts.flatMap((c) =>
      c.servicePeriods.map((period) => ({ ...period, contract: { paymentType: c.paymentType } })),
    );
    const current = currentPeriodOf(periods, now);
    const shown = current ?? latestPeriodOf(periods);
    if (!shown) continue;
    const latest = customer.planBlocks[0]
      ? summarizePlanBlock(customer.planBlocks[0], noticeDays)
      : null;
    const tests = current
      ? currentTests(customer.initialTests, firstMonthOf(periods, current.id))
      : null;
    const waiting = isWaitingForTests(tests, customer.planBlocks) ? tests : null;
    const plan = current
      ? planStatus(latest, planSince(periods, current, tests), today, noticeDays)
      : null;
    all.push({
      id: customer.id,
      fullName: customer.fullName,
      email: customer.email,
      whatsapp: customer.whatsapp,
      active: Boolean(current),
      pendingPlan: Boolean(plan && needsPlan(plan) && !waiting),
      testsWaitingDays: waiting
        ? businessDaysBetween(businessDate(waiting.createdAt), today)
        : null,
      plan,
      planUrgency: plan ? planUrgency(plan) : 0,
      programName: shown.program.name,
      paymentType: shown.contract.paymentType,
      coverageEnd: shown.endDate,
      coverageEndTime: shown.endDate.getTime(),
    });
  }

  return {
    filter,
    query,
    counts: countCustomers(all),
    rows: selectCustomers(all, filter, query),
  };
}

// ─── Ficha del cliente ──────────────────────────────────────────────────────

export type PanelPeriod = {
  id: string;
  reference: string;
  /** Número de mes del cliente (1, 2, …), según `numberCustomerMonths`. */
  monthNumber: number;
  programName: string;
  paymentType: PaymentType;
  paidAt: Date;
  startDate: Date;
  endDate: Date;
  current: boolean;
  /** Pagado pero todavía no empieza (pago tardío con un mes vigente, A20). */
  upcoming: boolean;
  amount: string;
  discountAmount: string | null;
  promotionCode: string | null;
  currency: string;
};

/** Lo que necesita el formulario de registrar o corregir una entrega. */
export type PanelDeliveryForm = {
  range: DeliveryDateRange;
  /** Fin del bloque anterior al que se registra o corrige. */
  previousEndsOn: DateString | null;
  /** Días hábiles de anticipación, para calcular cuándo volverá a "Pendientes de plan". */
  noticeDays: number;
};

export type PanelPlanBlock = PlanBlockSummary & {
  id: string;
  programName: string;
  reference: string;
  /** Número del mes pagado en que se entregó, como en `PanelPeriod`. */
  monthNumber: number;
  /** En curso, por empezar (entrega adelantada) o terminado; `null` si falta la duración. */
  phase: "current" | "upcoming" | "ended" | null;
  /** Envíos del plan por correo (Fase 11). */
  email: PlanEmailStatus;
  /** Solo en el más reciente, el único que se corrige o se quita. */
  correction: PanelDeliveryForm | null;
};

export type PanelPayment = {
  id: string;
  reference: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: string;
  currency: string;
  discountAmount: string | null;
  promotionCode: string | null;
  /** Fecha del pago, o de creación si no se pagó. */
  date: Date;
};

export type PanelSubscription = {
  id: string;
  reference: string;
  programName: string;
  status: SubscriptionStatus;
  /** Cancelación programada; nunca en una suscripción ya cancelada. */
  cancelAtPeriodEnd: boolean;
  /** `null` en una cancelada: ese periodo pudo no pagarse (el servicio se ve en `periods`). */
  currentPeriodEnd: Date | null;
  hasDiscount: boolean;
};

export type PanelCustomerDetail = {
  id: string;
  fullName: string;
  email: string;
  whatsapp: string;
  createdAt: Date;
  active: boolean;
  pendingPlan: boolean;
  /** Días hábiles esperando sus pruebas; `null` si no se esperan. */
  testsWaitingDays: number | null;
  plan: PlanStatus | null;
  /** Bloques de plan, el más reciente primero. */
  blocks: PanelPlanBlock[];
  /** Pruebas iniciales: las enviadas y si se están esperando otras (Fase 12). */
  tests: PanelInitialTests;
  /** Para registrar la siguiente entrega. */
  newDelivery: PanelDeliveryForm;
  periods: PanelPeriod[];
  payments: PanelPayment[];
  subscriptions: PanelSubscription[];
  /** Recordatorios de renovación (Fase 16); `null` si no le tocan, p. ej. con suscripción. */
  renewal: PanelRenewal | null;
  /** Contratos que todavía esperan un pago (p. ej. una transferencia sin confirmar). */
  pendingContracts: Array<{ reference: string; programName: string; status: ContractStatus }>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ficha de un cliente, o `null` si no existe o nunca pagó un mes. */
export async function getPanelCustomer(
  id: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<PanelCustomerDetail | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const customer = await db.customer.findUnique({
    where: { id },
    include: {
      planBlocks: {
        ...LIVE_BLOCKS,
        include: {
          program: { select: { name: true } },
          servicePeriod: {
            select: { contract: { select: { reference: true } } },
          },
          emails: { orderBy: { createdAt: "desc" } },
        },
      },
      initialTests: {
        include: { program: { select: { name: true } }, links: { select: { expiresAt: true } } },
      },
      contracts: {
        include: {
          program: { select: { name: true } },
          payments: true,
          servicePeriods: {
            include: { program: { select: { name: true } }, payment: true, renewalReminders: true },
          },
          subscription: true,
        },
      },
    },
  });
  if (!customer) return null;

  const periods = customer.contracts.flatMap((contract) =>
    contract.servicePeriods.map((period) => ({ ...period, contract })),
  );
  if (periods.length === 0) return null;
  const current = currentPeriodOf(periods, now);
  const t = now.getTime();
  const today = businessDate(now);

  const monthNumbers = numberCustomerMonths(periods);
  const noticeDays = getConfig().PLAN_NOTICE_BUSINESS_DAYS;
  const summaries = customer.planBlocks.map((block) => summarizePlanBlock(block, noticeDays));
  const requested = current
    ? currentTests(customer.initialTests, firstMonthOf(periods, current.id))
    : null;
  const tests = summarizeInitialTests(customer.initialTests, requested, customer.planBlocks, now);
  const plan = current
    ? planStatus(summaries[0] ?? null, planSince(periods, current, requested), today, noticeDays)
    : null;
  /** El formulario de una entrega que va después del bloque `previous`. */
  const deliveryFormAfter = (previous: PlanBlockSummary | undefined): PanelDeliveryForm => ({
    range: deliveryDateRange(firstPaidAt(periods), previous?.deliveredOn ?? null, now),
    previousEndsOn: previous?.endsOn ?? null,
    noticeDays,
  });
  const blocks = customer.planBlocks.map((block, index): PanelPlanBlock => {
    const summary = summaries[index]!;
    return {
      ...summary,
      id: block.id,
      programName: block.program.name,
      reference: block.servicePeriod.contract.reference,
      monthNumber: monthNumbers.get(block.servicePeriodId)!,
      phase: !summary.endsOn
        ? null
        : summary.endsOn < today
          ? "ended"
          : summary.startsOn > today
            ? "upcoming"
            : "current",
      email: planEmailStatus(block.emails),
      correction: index === 0 ? deliveryFormAfter(summaries[1]) : null,
    };
  });

  const panelPeriods: PanelPeriod[] = periods
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime())
    .map((period) => ({
      id: period.id,
      reference: period.contract.reference,
      monthNumber: monthNumbers.get(period.id)!,
      programName: period.program.name,
      paymentType: period.contract.paymentType,
      paidAt: period.paidAt,
      startDate: period.startDate,
      endDate: period.endDate,
      current: period.id === current?.id,
      upcoming: period.startDate.getTime() > t,
      amount: period.payment.amount.toFixed(2),
      discountAmount: period.payment.discountAmount?.toFixed(2) ?? null,
      promotionCode: period.payment.promotionCode,
      currency: period.payment.currency,
    }));

  const payments: PanelPayment[] = customer.contracts
    .flatMap((contract) => contract.payments.map((payment) => ({ ...payment, contract })))
    .map((payment) => ({
      id: payment.id,
      reference: payment.contract.reference,
      method: payment.method,
      status: payment.status,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      discountAmount: payment.discountAmount?.toFixed(2) ?? null,
      promotionCode: payment.promotionCode,
      date: payment.paidAt ?? payment.createdAt,
    }))
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const subscriptions: PanelSubscription[] = customer.contracts
    .flatMap(({ subscription, reference, program }) =>
      subscription ? [{ ...subscription, reference, programName: program.name }] : [],
    )
    .sort((a, b) => (b.currentPeriodEnd?.getTime() ?? 0) - (a.currentPeriodEnd?.getTime() ?? 0))
    .map((subscription) => {
      const canceled = subscription.status === "canceled";
      return {
        id: subscription.id,
        reference: subscription.reference,
        programName: subscription.programName,
        status: subscription.status,
        cancelAtPeriodEnd: !canceled && subscription.cancelAtPeriodEnd,
        currentPeriodEnd: canceled ? null : subscription.currentPeriodEnd,
        hasDiscount: subscription.hasDiscount,
      };
    });

  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    whatsapp: customer.whatsapp,
    createdAt: customer.createdAt,
    active: Boolean(current),
    pendingPlan: Boolean(plan && needsPlan(plan) && !tests.pending),
    testsWaitingDays: tests.pending
      ? businessDaysBetween(businessDate(tests.pending.requestedAt), today)
      : null,
    plan,
    blocks,
    tests,
    newDelivery: deliveryFormAfter(summaries[0]),
    periods: panelPeriods,
    payments,
    subscriptions,
    renewal: summarizeRenewal(customer, now),
    pendingContracts: customer.contracts
      .filter((contract) => contract.status === "pending_payment")
      .map((contract) => ({
        reference: contract.reference,
        programName: contract.program.name,
        status: contract.status,
      })),
  };
}
