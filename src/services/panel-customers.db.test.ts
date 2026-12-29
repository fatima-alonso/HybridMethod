import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { PaymentType } from "@/generated/prisma/client";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { dateStringToDbDate, type DateString } from "@/utils/business-calendar";
import { planBlockDates } from "@/utils/plan-block";
import { addOneBusinessMonth } from "@/utils/service-period";

import {
  getPanelCustomer,
  listPanelCustomers,
  parseCustomerFilter,
} from "./panel-customers.service";
import { syncProgramCatalog } from "./program.service";

const DAY = 24 * 3600_000;

describe.skipIf(!testDatabaseUrl)("clientes del panel (Fase 9, DECISIONS B20 c)", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  // Viernes 18 de diciembre de 2026, 10:00 en Ciudad de México.
  const now = new Date("2026-12-18T16:00:00Z");
  let referenceSeq = 0;

  beforeEach(async () => {
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
  });
  afterAll(() => prisma.$disconnect());

  /** Cliente con meses pagados (`paidAt` de cada mes) y, si acaso, su plan (4 semanas). */
  async function customerWith(
    name: string,
    months: Array<{ paidAt: Date; deliveredOn?: DateString; weeks?: number | null }>,
    options: { paymentType?: PaymentType; program?: string; pendingOnly?: boolean } = {},
  ) {
    const program = await prisma.program.findUniqueOrThrow({
      where: { slug: options.program ?? "hm-run" },
    });
    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^a-z]/g, "");
    const customer = await prisma.customer.create({
      data: {
        fullName: name,
        email: `${slug}@example.com`,
        whatsapp: `+5255${String(10_000_000 + referenceSeq).slice(-8)}`,
      },
    });
    const first = months[0]?.paidAt;
    const last = months.at(-1)?.paidAt;
    const contract = await prisma.contract.create({
      data: {
        reference: `HM-2026-${String(++referenceSeq).padStart(6, "0")}`,
        customerId: customer.id,
        programId: program.id,
        paymentType: options.paymentType ?? "one_time",
        status: options.pendingOnly ? "pending_payment" : "active",
        amount: program.monthlyPrice,
        currency: "MXN",
        serviceStartDate: options.pendingOnly ? null : first,
        serviceEndDate: options.pendingOnly || !last ? null : addOneBusinessMonth(last),
      },
    });
    for (const [index, month] of months.entries()) {
      const payment = await prisma.payment.create({
        data: {
          contractId: contract.id,
          method: "stripe_one_time",
          amount: program.monthlyPrice,
          currency: "MXN",
          status: "succeeded",
          paidAt: month.paidAt,
        },
      });
      const period = await prisma.servicePeriod.create({
        data: {
          contractId: contract.id,
          paymentId: payment.id,
          programId: program.id,
          sequence: index + 1,
          paidAt: month.paidAt,
          startDate: month.paidAt,
          endDate: addOneBusinessMonth(month.paidAt),
        },
      });
      if (!month.deliveredOn) continue;
      const weeks = month.weeks === undefined ? 4 : month.weeks;
      const dates = weeks ? planBlockDates(month.deliveredOn, weeks, null) : null;
      await prisma.planBlock.create({
        data: {
          customerId: customer.id,
          programId: program.id,
          servicePeriodId: period.id,
          deliveredOn: dateStringToDbDate(month.deliveredOn),
          weeks,
          startsOn: dateStringToDbDate(month.deliveredOn),
          endsOn: dates && dateStringToDbDate(dates.endsOn),
        },
      });
    }
    return customer;
  }

  it("clasifica en pendientes de plan, activos, inactivos y todos", async () => {
    // Pagó el martes 15 y no tiene plan: pendiente (y activo), 3 días hábiles esperando.
    const ana = await customerWith("Ana López", [{ paidAt: new Date("2026-12-15T16:00:00Z") }]);
    // Mes vigente con el plan registrado: activo, no pendiente.
    const beto = await customerWith("Beto Ruiz", [
      { paidAt: new Date("2026-12-01T16:00:00Z"), deliveredOn: "2026-12-03" },
    ]);
    // Su último mes terminó: inactivo (aunque ese mes no tuviera plan registrado).
    const carla = await customerWith("Carla Díaz", [
      { paidAt: new Date(now.getTime() - 45 * DAY) },
    ]);
    // Nunca pagó (solo una transferencia pendiente): no aparece en ninguna lista.
    await customerWith("Diego Sin Pago", [], { pendingOnly: true });

    const pending = await listPanelCustomers({ filter: "pendientes" }, prisma, now);
    expect(pending.counts).toEqual({
      pendientes: 1,
      pruebas: 0,
      activos: 2,
      inactivos: 1,
      todos: 3,
    });
    expect(pending.rows.map((r) => r.id)).toEqual([ana.id]);
    expect(pending.rows[0]).toMatchObject({
      active: true,
      pendingPlan: true,
      plan: { kind: "none", daysWaiting: 3 },
      programName: "HM RUN",
      paymentType: "one_time",
      whatsapp: expect.stringMatching(/^\+52/),
    });

    const active = await listPanelCustomers({ filter: "activos" }, prisma, now);
    // Primero el que termina antes.
    expect(active.rows.map((r) => r.id)).toEqual([beto.id, ana.id]);
    expect(active.rows[0]).toMatchObject({
      pendingPlan: false,
      plan: { kind: "covered", endsOn: "2026-12-30" },
    });

    const inactive = await listPanelCustomers({ filter: "inactivos" }, prisma, now);
    expect(inactive.rows.map((r) => r.id)).toEqual([carla.id]);
    expect(inactive.rows[0]).toMatchObject({ active: false, pendingPlan: false, plan: null });

    const all = await listPanelCustomers({ filter: "todos" }, prisma, now);
    expect(all.rows.map((r) => r.fullName)).toEqual(["Ana López", "Beto Ruiz", "Carla Díaz"]);
  });

  it("Pendientes de plan sigue los bloques, no los meses pagados (Fase 10, DECISIONS A44)", async () => {
    const at = (day: string) => new Date(`${day}T16:00:00Z`);
    // Renovó el 10 de diciembre, pero su plan de 8 semanas sigue: no está pendiente.
    await customerWith("Cubierta", [
      { paidAt: at("2026-11-10"), deliveredOn: "2026-11-12", weeks: 8 },
      { paidAt: at("2026-12-10") },
    ]);
    // Su plan terminó el 9 de diciembre y siguió pagando: 7 días hábiles (10, 11, 14 a 18).
    await customerWith("Terminado", [
      { paidAt: at("2026-11-10"), deliveredOn: "2026-11-12", weeks: 4 },
      { paidAt: at("2026-12-10") },
    ]);
    // Termina el miércoles 23: faltan 3 días hábiles. El que termina el jueves 24, todavía no.
    await customerWith("Por Terminar", [
      { paidAt: at("2026-12-01"), deliveredOn: "2026-12-03", weeks: 3 },
    ]);
    await customerWith("Falta Poco", [
      { paidAt: at("2026-12-01"), deliveredOn: "2026-12-04", weeks: 3 },
    ]);
    // Regresó después de dos meses: espera desde que volvió a pagar.
    await customerWith("Regreso", [
      { paidAt: at("2026-09-01"), deliveredOn: "2026-09-02", weeks: 4 },
      { paidAt: at("2026-12-16") },
    ]);
    // Entrega anterior a la Fase 10, sin duración.
    await customerWith("Sin Duracion", [
      { paidAt: at("2026-12-01"), deliveredOn: "2026-12-03", weeks: null },
    ]);

    const list = await listPanelCustomers({ filter: "pendientes" }, prisma, now);
    expect(list.rows.map((r) => [r.fullName, r.plan])).toEqual([
      ["Terminado", { kind: "ended", endsOn: "2026-12-09", daysWaiting: 7 }],
      ["Regreso", { kind: "ended", endsOn: "2026-09-29", daysWaiting: 2 }],
      ["Por Terminar", { kind: "ending", endsOn: "2026-12-23", daysLeft: 3 }],
      ["Sin Duracion", { kind: "no_duration", deliveredOn: "2026-12-03" }],
    ]);
    expect(list.counts.activos).toBe(6);
  });

  it("un bloque quitado no cuenta", async () => {
    const ana = await customerWith("Ana López", [
      { paidAt: new Date("2026-12-15T16:00:00Z"), deliveredOn: "2026-12-16" },
    ]);
    await prisma.planBlock.updateMany({ data: { removedAt: now } });
    const list = await listPanelCustomers({ filter: "pendientes" }, prisma, now);
    expect(list.rows.map((r) => r.id)).toEqual([ana.id]);
    expect((await getPanelCustomer(ana.id, prisma, now))!.blocks).toEqual([]);
  });

  it("busca por nombre o correo sin importar mayúsculas ni acentos", async () => {
    await customerWith("José Pérez", [{ paidAt: new Date("2026-12-15T16:00:00Z") }]);
    await customerWith("Luisa Gómez", [{ paidAt: new Date("2026-12-15T16:00:00Z") }]);
    const byName = await listPanelCustomers({ filter: "todos", query: "jose" }, prisma, now);
    expect(byName.rows.map((r) => r.fullName)).toEqual(["José Pérez"]);
    const byEmail = await listPanelCustomers(
      { filter: "todos", query: "LUISAGOMEZ@" },
      prisma,
      now,
    );
    expect(byEmail.rows.map((r) => r.fullName)).toEqual(["Luisa Gómez"]);
    // Los conteos de los filtros no dependen de la búsqueda.
    expect(byEmail.counts.todos).toBe(2);
  });

  it("un filtro desconocido vuelve a Pendientes de plan", () => {
    expect(parseCustomerFilter("activos")).toBe("activos");
    expect(parseCustomerFilter("<script>")).toBe("pendientes");
    expect(parseCustomerFilter(undefined)).toBe("pendientes");
  });

  it("la ficha trae contacto, bloques, meses, pagos y los datos para registrar o corregir", async () => {
    const elena = await customerWith("Elena Mora", [
      { paidAt: new Date("2026-11-10T16:00:00Z"), deliveredOn: "2026-11-12" },
      { paidAt: new Date("2026-12-10T16:00:00Z") },
    ]);
    const detail = await getPanelCustomer(elena.id, prisma, now);
    expect(detail).toMatchObject({
      fullName: "Elena Mora",
      email: "elenamora@example.com",
      active: true,
      pendingPlan: true,
    });
    expect(detail!.periods.map((p) => [p.monthNumber, p.current])).toEqual([
      [2, true],
      [1, false],
    ]);
    expect(detail!.blocks).toHaveLength(1);
    expect(detail!.blocks[0]).toMatchObject({
      monthNumber: 1,
      weeks: 4,
      startsOn: "2026-11-12",
      endsOn: "2026-12-09",
      phase: "ended",
      correction: {
        range: { minDate: "2026-11-10", maxDate: "2026-12-18" },
        previousEndsOn: null,
        noticeDays: 3,
      },
    });
    expect(detail!.newDelivery).toEqual({
      range: { minDate: "2026-11-12", maxDate: "2026-12-18" },
      previousEndsOn: "2026-12-09",
      noticeDays: 3,
    });
    expect(detail!.payments).toHaveLength(2);
    expect(detail!.payments[0]).toMatchObject({ status: "succeeded", amount: "1200.00" });
  });

  it("numera los meses seguidos por cliente, aunque cada pago único sea otro contrato", async () => {
    const ana = await customerWith("Ana López", [{ paidAt: new Date("2026-10-10T16:00:00Z") }]);
    // Otras dos contrataciones, creadas en desorden, que pasan a ser de Ana.
    for (const [name, day] of [
      ["Ana Tres", "2026-12-10"],
      ["Ana Dos", "2026-11-10"],
    ] as const) {
      const other = await customerWith(name, [
        { paidAt: new Date(`${day}T16:00:00Z`), deliveredOn: day },
      ]);
      await prisma.contract.updateMany({
        where: { customerId: other.id },
        data: { customerId: ana.id },
      });
      await prisma.planBlock.updateMany({
        where: { customerId: other.id },
        data: { customerId: ana.id },
      });
    }
    const detail = (await getPanelCustomer(ana.id, prisma, now))!;
    expect(new Set(detail.periods.map((p) => p.reference)).size).toBe(3);
    expect(detail.periods.map((p) => p.monthNumber)).toEqual([3, 2, 1]);
    expect(detail.blocks.map((b) => [b.deliveredOn, b.monthNumber])).toEqual([
      ["2026-12-10", 3],
      ["2026-11-10", 2],
    ]);
  });

  it("una suscripción cancelada no muestra el fin del periodo ni la cancelación programada", async () => {
    const ana = await customerWith("Ana López", [{ paidAt: new Date("2026-12-10T16:00:00Z") }], {
      paymentType: "subscription",
    });
    const contract = await prisma.contract.findFirstOrThrow({ where: { customerId: ana.id } });
    const currentPeriodEnd = new Date("2027-02-10T16:00:00Z");
    await prisma.subscription.create({
      data: {
        customerId: ana.id,
        programId: contract.programId,
        contractId: contract.id,
        stripeSubscriptionId: "sub_test",
        status: "active",
        currentPeriodEnd,
        cancelAtPeriodEnd: true,
      },
    });
    const shown = async () => (await getPanelCustomer(ana.id, prisma, now))!.subscriptions;
    expect(await shown()).toMatchObject([{ currentPeriodEnd, cancelAtPeriodEnd: true }]);
    await prisma.subscription.updateMany({ data: { status: "canceled" } });
    expect(await shown()).toMatchObject([
      { status: "canceled", currentPeriodEnd: null, cancelAtPeriodEnd: false },
    ]);
  });

  it("la ficha no existe para un id inválido, desconocido o de alguien que nunca pagó", async () => {
    const neverPaid = await customerWith("Diego Sin Pago", [], { pendingOnly: true });
    expect(await getPanelCustomer("no-es-un-uuid", prisma, now)).toBeNull();
    expect(await getPanelCustomer("00000000-0000-4000-8000-000000000000", prisma, now)).toBeNull();
    expect(await getPanelCustomer(neverPaid.id, prisma, now)).toBeNull();
  });
});
