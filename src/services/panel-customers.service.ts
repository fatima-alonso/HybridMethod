import type {
  ContractStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  SubscriptionStatus,
} from "@/generated/prisma/client";
import { getPrisma, type Db } from "@/lib/prisma";
import {
  businessDate,
  businessDaysBetween,
  dbDateToDateString,
  type DateString,
} from "@/utils/business-calendar";

import { deliveryDateRange } from "./delivery.service";

/**
 * Clientes en el panel de Ferro (Fase 9, DECISIONS B20 c, A43, SDD §7.9). Solo lectura: lo
 * usan las páginas del panel, que exigen la sesión antes de llamar aquí.
 *
 * Definiciones (B20 c), con "mes pagado" = un ServicePeriod:
 * - **Activo**: tiene un mes pagado vigente (`startDate ≤ ahora < endDate`).
 * - **Inactivo**: pagó alguna vez y hoy no tiene un mes pagado vigente.
 * - **Pendiente de plan**: activo cuyo mes vigente no tiene entrega registrada. Los pendientes
 *   también cuentan como activos.
 * - **Todos**: activos e inactivos. Quien nunca pagó (solo verificó su correo o dejó una
 *   transferencia pendiente) no aparece.
 */

export const CUSTOMER_FILTERS = ["pendientes", "activos", "inactivos", "todos"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
export const DEFAULT_CUSTOMER_FILTER: CustomerFilter = "pendientes";

export function parseCustomerFilter(value: unknown): CustomerFilter {
  return CUSTOMER_FILTERS.includes(value as CustomerFilter)
    ? (value as CustomerFilter)
    : DEFAULT_CUSTOMER_FILTER;
}

export type PanelCustomerRow = {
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
  /** Días hábiles desde el pago del mes vigente sin entrega; `null` si no está pendiente. */
  businessDaysWaiting: number | null;
};

export type PanelCustomerList = {
  filter: CustomerFilter;
  query: string;
  counts: Record<CustomerFilter, number>;
  rows: PanelCustomerRow[];
};

type PeriodRow = {
  id: string;
  startDate: Date;
  endDate: Date;
  paidAt: Date;
  planDeliveredOn: Date | null;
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

function latestPeriodOf<T extends PeriodRow>(periods: T[]): T | null {
  return [...periods].sort((a, b) => b.endDate.getTime() - a.endDate.getTime())[0] ?? null;
}

/** Minúsculas y sin acentos, para buscar "jose" y encontrar "José". */
function searchable(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const MAX_QUERY_LENGTH = 100;

export async function listPanelCustomers(
  input: { filter?: CustomerFilter; query?: string } = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<PanelCustomerList> {
  const filter = input.filter ?? DEFAULT_CUSTOMER_FILTER;
  const query = (input.query ?? "").trim().slice(0, MAX_QUERY_LENGTH);
  const customers = await db.customer.findMany({
    where: { contracts: { some: { servicePeriods: { some: {} } } } },
    select: {
      id: true,
      fullName: true,
      email: true,
      whatsapp: true,
      contracts: {
        select: {
          servicePeriods: {
            select: {
              id: true,
              startDate: true,
              endDate: true,
              paidAt: true,
              planDeliveredOn: true,
              program: { select: { name: true } },
              contract: { select: { paymentType: true } },
            },
          },
        },
      },
    },
  });

  const today = businessDate(now);
  const all: PanelCustomerRow[] = [];
  for (const customer of customers) {
    const periods = customer.contracts.flatMap((c) => c.servicePeriods);
    const current = currentPeriodOf(periods, now);
    const shown = current ?? latestPeriodOf(periods);
    if (!shown) continue;
    const pendingPlan = Boolean(current && !current.planDeliveredOn);
    all.push({
      id: customer.id,
      fullName: customer.fullName,
      email: customer.email,
      whatsapp: customer.whatsapp,
      active: Boolean(current),
      pendingPlan,
      programName: shown.program.name,
      paymentType: shown.contract.paymentType,
      coverageEnd: shown.endDate,
      businessDaysWaiting:
        pendingPlan && current ? businessDaysBetween(businessDate(current.paidAt), today) : null,
    });
  }

  const inFilter: Record<CustomerFilter, (row: PanelCustomerRow) => boolean> = {
    pendientes: (row) => row.pendingPlan,
    activos: (row) => row.active,
    inactivos: (row) => !row.active,
    todos: () => true,
  };
  const counts = Object.fromEntries(
    CUSTOMER_FILTERS.map((f) => [f, all.filter(inFilter[f]).length]),
  ) as Record<CustomerFilter, number>;

  const needle = searchable(query);
  const rows = all
    .filter(inFilter[filter])
    .filter(
      (row) =>
        !needle ||
        searchable(row.fullName).includes(needle) ||
        searchable(row.email).includes(needle),
    )
    .sort(compareFor(filter));

  return { filter, query, counts, rows };
}

/** Orden de cada filtro: lo más urgente primero. */
function compareFor(filter: CustomerFilter) {
  const byName = (a: PanelCustomerRow, b: PanelCustomerRow) =>
    a.fullName.localeCompare(b.fullName, "es");
  switch (filter) {
    case "pendientes":
      return (a: PanelCustomerRow, b: PanelCustomerRow) =>
        (b.businessDaysWaiting ?? 0) - (a.businessDaysWaiting ?? 0) || byName(a, b);
    case "activos":
      return (a: PanelCustomerRow, b: PanelCustomerRow) =>
        a.coverageEnd.getTime() - b.coverageEnd.getTime() || byName(a, b);
    case "inactivos":
      return (a: PanelCustomerRow, b: PanelCustomerRow) =>
        b.coverageEnd.getTime() - a.coverageEnd.getTime() || byName(a, b);
    case "todos":
      return byName;
  }
}

// ─── Ficha del cliente ──────────────────────────────────────────────────────

export type PanelPeriod = {
  id: string;
  reference: string;
  sequence: number;
  programName: string;
  paymentType: PaymentType;
  paidAt: Date;
  startDate: Date;
  endDate: Date;
  current: boolean;
  /** Pagado pero todavía no empieza (pago tardío con un mes vigente, A20). */
  upcoming: boolean;
  deliveredOn: DateString | null;
  deliveryRecordedAt: Date | null;
  /** Fechas permitidas para registrar la entrega (solo si falta). */
  deliveryRange: { minDate: DateString; maxDate: DateString } | null;
  amount: string;
  discountAmount: string | null;
  promotionCode: string | null;
  currency: string;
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
  cancelAtPeriodEnd: boolean;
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
  periods: PanelPeriod[];
  payments: PanelPayment[];
  subscriptions: PanelSubscription[];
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
      contracts: {
        include: {
          program: { select: { name: true } },
          payments: true,
          servicePeriods: { include: { program: { select: { name: true } }, payment: true } },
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

  const panelPeriods: PanelPeriod[] = periods
    .sort((a, b) => b.startDate.getTime() - a.startDate.getTime())
    .map((period) => ({
      id: period.id,
      reference: period.contract.reference,
      sequence: period.sequence,
      programName: period.program.name,
      paymentType: period.contract.paymentType,
      paidAt: period.paidAt,
      startDate: period.startDate,
      endDate: period.endDate,
      current: period.id === current?.id,
      upcoming: period.startDate.getTime() > t,
      deliveredOn: period.planDeliveredOn ? dbDateToDateString(period.planDeliveredOn) : null,
      deliveryRecordedAt: period.deliveryRecordedAt,
      deliveryRange: period.planDeliveredOn ? null : deliveryDateRange(period.paidAt, now),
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
    .filter((contract) => contract.subscription)
    .map((contract) => ({
      id: contract.subscription!.id,
      reference: contract.reference,
      programName: contract.program.name,
      status: contract.subscription!.status,
      cancelAtPeriodEnd: contract.subscription!.cancelAtPeriodEnd,
      currentPeriodEnd: contract.subscription!.currentPeriodEnd,
      hasDiscount: contract.subscription!.hasDiscount,
    }))
    .sort((a, b) => (b.currentPeriodEnd?.getTime() ?? 0) - (a.currentPeriodEnd?.getTime() ?? 0));

  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.email,
    whatsapp: customer.whatsapp,
    createdAt: customer.createdAt,
    active: Boolean(current),
    pendingPlan: Boolean(current && !current.planDeliveredOn),
    periods: panelPeriods,
    payments,
    subscriptions,
    pendingContracts: customer.contracts
      .filter((contract) => contract.status === "pending_payment")
      .map((contract) => ({
        reference: contract.reference,
        programName: contract.program.name,
        status: contract.status,
      })),
  };
}
