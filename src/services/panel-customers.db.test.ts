import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { PaymentType } from "@/generated/prisma/client";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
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

  /** Cliente con meses pagados (`paidAt` de cada mes) en un solo contrato. */
  async function customerWith(
    name: string,
    months: Array<{ paidAt: Date; deliveredOn?: string }>,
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
      await prisma.servicePeriod.create({
        data: {
          contractId: contract.id,
          paymentId: payment.id,
          programId: program.id,
          sequence: index + 1,
          paidAt: month.paidAt,
          startDate: month.paidAt,
          endDate: addOneBusinessMonth(month.paidAt),
          planDeliveredOn: month.deliveredOn ? new Date(`${month.deliveredOn}T00:00:00Z`) : null,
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
    expect(pending.counts).toEqual({ pendientes: 1, activos: 2, inactivos: 1, todos: 3 });
    expect(pending.rows.map((r) => r.id)).toEqual([ana.id]);
    expect(pending.rows[0]).toMatchObject({
      active: true,
      pendingPlan: true,
      businessDaysWaiting: 3,
      programName: "HM RUN",
      paymentType: "one_time",
      whatsapp: expect.stringMatching(/^\+52/),
    });

    const active = await listPanelCustomers({ filter: "activos" }, prisma, now);
    // Primero el que termina antes.
    expect(active.rows.map((r) => r.id)).toEqual([beto.id, ana.id]);
    expect(active.rows[0]).toMatchObject({ pendingPlan: false, businessDaysWaiting: null });

    const inactive = await listPanelCustomers({ filter: "inactivos" }, prisma, now);
    expect(inactive.rows.map((r) => r.id)).toEqual([carla.id]);
    expect(inactive.rows[0]).toMatchObject({ active: false, pendingPlan: false });

    const all = await listPanelCustomers({ filter: "todos" }, prisma, now);
    expect(all.rows.map((r) => r.fullName)).toEqual(["Ana López", "Beto Ruiz", "Carla Díaz"]);
  });

  it("un cliente con varios meses se clasifica por el vigente, no por los anteriores", async () => {
    const renewed = await customerWith("Elena Mora", [
      { paidAt: new Date("2026-11-10T16:00:00Z"), deliveredOn: "2026-11-12" },
      { paidAt: new Date("2026-12-10T16:00:00Z") },
    ]);
    const list = await listPanelCustomers({ filter: "pendientes" }, prisma, now);
    expect(list.rows.map((r) => r.id)).toEqual([renewed.id]);
    expect(list.rows[0]?.coverageEnd).toEqual(
      addOneBusinessMonth(new Date("2026-12-10T16:00:00Z")),
    );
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

  it("la ficha trae contacto, meses con su entrega, pagos y el rango para registrar", async () => {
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
    expect(detail!.periods.map((p) => [p.sequence, p.current, p.deliveredOn])).toEqual([
      [2, true, null],
      [1, false, "2026-11-12"],
    ]);
    expect(detail!.periods[0]!.deliveryRange).toEqual({
      minDate: "2026-12-10",
      maxDate: "2026-12-18",
    });
    expect(detail!.periods[1]!.deliveryRange).toBeNull();
    expect(detail!.payments).toHaveLength(2);
    expect(detail!.payments[0]).toMatchObject({ status: "succeeded", amount: "1200.00" });
  });

  it("la ficha no existe para un id inválido, desconocido o de alguien que nunca pagó", async () => {
    const neverPaid = await customerWith("Diego Sin Pago", [], { pendingOnly: true });
    expect(await getPanelCustomer("no-es-un-uuid", prisma, now)).toBeNull();
    expect(await getPanelCustomer("00000000-0000-4000-8000-000000000000", prisma, now)).toBeNull();
    expect(await getPanelCustomer(neverPaid.id, prisma, now)).toBeNull();
  });
});
