import type { Contract, Payment, ServicePeriod } from "@/generated/prisma/client";
import { isProgramSlug } from "@/content/programs";
import { getPrisma, type Db } from "@/lib/prisma";
import { addDays, businessDate, dateStringToDbDate } from "@/utils/business-calendar";
import { addOneBusinessMonth, numberCustomerMonths } from "@/utils/service-period";

import { NON_RENEWING } from "./contract.service";
import { settlePlaceHolds } from "./places.service";

/**
 * Meses pagados (DECISIONS A19, SDD §5.3 ServicePeriod). Cada pago confirmado abre un mes que va
 * de la fecha de pago al mismo día del mes siguiente. Si el cliente ya tiene un mes pagado que
 * todavía no termina, el nuevo empieza cuando termina ese (pago por adelantado, A20).
 */

/**
 * Fin del último mes pagado del cliente que sigue vigente o por empezar (pago único o
 * transferencia), o `null`. `excludeContractId` deja fuera el contrato que se está pagando.
 */
export async function currentCoverageEnd(
  customerId: string,
  db: Db,
  now: Date,
  excludeContractId?: string,
): Promise<Date | null> {
  const latest = await db.contract.findFirst({
    where: {
      customerId,
      status: { in: ["active", "scheduled"] },
      paymentType: { in: [...NON_RENEWING] },
      serviceEndDate: { gt: now },
      ...(excludeContractId ? { id: { not: excludeContractId } } : {}),
    },
    orderBy: { serviceEndDate: "desc" },
    select: { serviceEndDate: true },
  });
  return latest?.serviceEndDate ?? null;
}

/** Periodo del mes que abre un pago confirmado en `paidAt` para pago único o transferencia. */
export async function nextOneMonthPeriod(
  contract: Pick<Contract, "id" | "customerId">,
  paidAt: Date,
  db: Db,
): Promise<{ serviceStartDate: Date; serviceEndDate: Date }> {
  const coverageEnd = await currentCoverageEnd(contract.customerId, db, paidAt, contract.id);
  const serviceStartDate =
    coverageEnd && coverageEnd.getTime() > paidAt.getTime() ? coverageEnd : paidAt;
  return { serviceStartDate, serviceEndDate: addOneBusinessMonth(serviceStartDate) };
}

/** Número de un mes pagado del cliente, igual que en su ficha del panel (A44). */
export async function customerMonthNumber(
  period: Pick<ServicePeriod, "id" | "sequence">,
  customerId: string,
  db: Db = getPrisma(),
): Promise<number> {
  const periods = await db.servicePeriod.findMany({
    where: { contract: { customerId } },
    select: { id: true, programId: true, startDate: true, endDate: true, paidAt: true },
  });
  return numberCustomerMonths(periods).get(period.id) ?? period.sequence;
}

/** Días naturales entre el pago y el recordatorio de las pruebas (B21 c). */
export const TESTS_REMINDER_DAYS = 2;

/** Un mes pagado recién creado y, si con él se pidieron pruebas iniciales, cuáles. */
export type NewServicePeriod = ServicePeriod & { initialTestId: string | null };

/**
 * Registra el mes pagado (`sequence` = siguiente número de mes del contrato). Si es el "Mes 1" del
 * cliente (nuevo, cambio de programa o regreso después de un mes o más), también le pide las pruebas
 * iniciales de ese programa, en la misma transacción que el pago (Fase 13, DECISIONS A48). El enlace
 * se crea después, al mandar el correo.
 */
export async function createServicePeriod(
  input: {
    contract: Pick<Contract, "id" | "programId" | "customerId">;
    payment: Pick<Payment, "id">;
    /** Programa de ese mes si no es el del contrato (suscripción con cambio de plan, A21). */
    programId?: string;
    paidAt: Date;
    serviceStartDate: Date;
    serviceEndDate: Date;
  },
  db: Db = getPrisma(),
): Promise<NewServicePeriod> {
  const previous = await db.servicePeriod.count({ where: { contractId: input.contract.id } });
  const period = await db.servicePeriod.create({
    data: {
      contractId: input.contract.id,
      paymentId: input.payment.id,
      programId: input.programId ?? input.contract.programId,
      sequence: previous + 1,
      paidAt: input.paidAt,
      startDate: input.serviceStartDate,
      endDate: input.serviceEndDate,
      createdAt: input.paidAt,
    },
  });
  // Con el pago, su lugar ya no depende de la lista de espera ni de una invitación (Fase 17, A53).
  await settlePlaceHolds(input.contract.customerId, db, input.paidAt);
  return { ...period, initialTestId: await askForTests(period, input.contract.customerId, db) };
}

async function askForTests(
  period: ServicePeriod,
  customerId: string,
  db: Db,
): Promise<string | null> {
  if ((await customerMonthNumber(period, customerId, db)) !== 1) return null;
  const program = await db.program.findUniqueOrThrow({ where: { id: period.programId } });
  if (!isProgramSlug(program.slug)) return null;
  const test = await db.initialTest.create({
    data: {
      customerId,
      programId: program.id,
      reminderDueOn: dateStringToDbDate(addDays(businessDate(period.paidAt), TESTS_REMINDER_DAYS)),
      createdAt: period.paidAt,
    },
  });
  return test.id;
}
