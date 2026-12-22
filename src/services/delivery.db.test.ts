import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

import type { DateString } from "@/utils/business-calendar";

import {
  DeliveryLinkUnavailableError,
  InvalidDeliveryDateError,
  NotFoundError,
  StalePlanBlockError,
} from "./errors";
import { syncProgramCatalog } from "./program.service";

const sendTransferPendingEmail = vi.fn();
const sendPaymentReceivedEmail = vi.fn();
vi.mock("./email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./email.service")>()),
  sendTransferPendingEmail: (...args: unknown[]) => sendTransferPendingEmail(...args),
  sendTransferConfirmedEmail: async () => ({ mode: "console" }),
  sendWelcomeEmail: async () => ({ mode: "console" }),
  sendPaymentReceivedEmail: (...args: unknown[]) => sendPaymentReceivedEmail(...args),
}));

const { createTransferApproval, requestTransfer } = await import("./transfer.service");
const { createContract } = await import("./contract.service");
const { confirmTransfer } = await import("./transfer-approval.service");
const {
  confirmDelivery,
  correctDelivery,
  getDeliveryView,
  recordDeliveryFromPanel,
  removeDelivery,
} = await import("./delivery.service");
const { runDailyJobs, startOfBusinessDay } = await import("./cron.service");

const PIN = "482917";
const HOUR = 3600_000;
const DAY = 24 * HOUR;

describe.skipIf(!testDatabaseUrl)("entrega del plan y cron diario (DECISIONS A19, A20)", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  // Martes 24 de noviembre de 2026, 10:00 en Ciudad de México.
  const paidAt = new Date("2026-11-24T16:00:00Z");
  let pinHash: string;

  beforeAll(async () => {
    pinHash = await hashApprovalPin(PIN, 4);
  });
  beforeEach(async () => {
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    for (const mock of [sendTransferPendingEmail, sendPaymentReceivedEmail]) {
      mock.mockReset().mockResolvedValue({ mode: "console" });
    }
  });
  afterAll(() => prisma.$disconnect());

  const tokenFrom = (url: string, marker: string) => url.split(marker)[1]!;

  /** Transferencia confirmada por Ferro en `paidAt`. Devuelve el token del botón de entrega. */
  async function paidMonth(email = "ana@example.com") {
    await requestTransfer(
      {
        verifiedEmail: email,
        fullName: "Ana López",
        whatsapp: "+525512345678",
        programSlug: "hm-run",
      },
      {},
      prisma,
      new Date(paidAt.getTime() - HOUR),
    );
    const approvalUrl = (sendTransferPendingEmail.mock.calls.at(-1)?.[0] as { confirmUrl: string })
      .confirmUrl;
    const result = await confirmTransfer(
      { token: tokenFrom(approvalUrl, "/transfer/confirm/"), pin: PIN },
      {},
      prisma,
      paidAt,
      pinHash,
    );
    const deliveryUrl = (sendPaymentReceivedEmail.mock.calls.at(-1)?.[0] as { deliveryUrl: string })
      .deliveryUrl;
    return { ...result, deliveryToken: tokenFrom(deliveryUrl, "/plan/entrega/") };
  }

  describe("registro de la entrega", () => {
    it("la página es de solo lectura y propone hoy como fecha", async () => {
      const { deliveryToken } = await paidMonth();
      const at = new Date("2026-11-26T18:00:00Z");
      const view = await getDeliveryView(deliveryToken, prisma, at);
      expect(view).toMatchObject({
        state: "valid",
        range: { minDate: "2026-11-24", maxDate: "2026-11-26" },
        previousEndsOn: null,
        details: { customerName: "Ana López", programName: "HM RUN" },
      });
      await getDeliveryView(deliveryToken, prisma, at);
      expect(await prisma.planBlock.count()).toBe(0);
    });

    it("guarda la fecha elegida, marca el botón y audita", async () => {
      const { deliveryToken, servicePeriod } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      const result = await confirmDelivery(
        { token: deliveryToken, deliveredOn: "2026-11-25", weeks: 4 },
        { ip: "203.0.113.9", userAgent: "vitest" },
        prisma,
        at,
      );
      expect(result).toEqual({
        deliveredOn: "2026-11-25",
        weeks: 4,
        startsOn: "2026-11-25",
        endsOn: "2026-12-22",
        noticeOn: "2026-12-17",
        alreadyRecorded: false,
      });
      const block = await prisma.planBlock.findFirstOrThrow();
      expect(block).toMatchObject({ servicePeriodId: servicePeriod.id, recordedAt: at });
      const period = await prisma.servicePeriod.findUniqueOrThrow({
        where: { id: servicePeriod.id },
        include: { deliveryLinks: true, contract: true },
      });
      expect(period.deliveryLinks[0]!.usedAt).toEqual(at);
      // Solo es referencia: el contrato y su periodo no cambian.
      expect(period.contract.status).toBe("active");
      expect(period.startDate).toEqual(paidAt);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "plan.delivered" } });
      expect(audit).toMatchObject({
        actor: "ferro",
        ip: "203.0.113.9",
        entityType: "PlanBlock",
        entityId: block.id,
        metadata: { source: "email_link", deliveredOn: "2026-11-25", weeks: 4 },
      });
      expect(await getDeliveryView(deliveryToken, prisma, at)).toMatchObject({
        state: "delivered",
        block: { deliveredOn: "2026-11-25", weeks: 4, endsOn: "2026-12-22" },
      });
    });

    it("rechaza una fecha futura o anterior al pago", async () => {
      const { deliveryToken } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      await expect(
        confirmDelivery(
          { token: deliveryToken, deliveredOn: "2026-11-28", weeks: 4 },
          {},
          prisma,
          at,
        ),
      ).rejects.toMatchObject({ constructor: InvalidDeliveryDateError, reason: "future" });
      await expect(
        confirmDelivery(
          { token: deliveryToken, deliveredOn: "2026-11-23", weeks: 4 },
          {},
          prisma,
          at,
        ),
      ).rejects.toMatchObject({ reason: "before_payment" });
      expect(await prisma.planBlock.count()).toBe(0);
    });

    it("una segunda vez (con este u otro botón) devuelve la fecha ya registrada sin cambiarla", async () => {
      const { deliveryToken } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      await confirmDelivery(
        { token: deliveryToken, deliveredOn: "2026-11-25", weeks: 4 },
        {},
        prisma,
        at,
      );
      const again = await confirmDelivery(
        { token: deliveryToken, deliveredOn: "2026-11-27", weeks: 4 },
        {},
        prisma,
        at,
      );
      expect(again).toMatchObject({ deliveredOn: "2026-11-25", alreadyRecorded: true });
      expect(await prisma.auditLog.count({ where: { action: "plan.delivered" } })).toBe(1);
    });

    it("dos botones del mismo mes al mismo tiempo registran una sola fecha", async () => {
      const { deliveryToken, servicePeriod } = await paidMonth();
      const { createPlanDeliveryLink } = await import("./delivery-link");
      const other = await createPlanDeliveryLink(servicePeriod.id, prisma, paidAt);
      const at = new Date("2026-11-27T18:00:00Z");
      const results = await Promise.all([
        confirmDelivery(
          { token: deliveryToken, deliveredOn: "2026-11-25", weeks: 4 },
          {},
          prisma,
          at,
        ),
        confirmDelivery(
          { token: other.token, deliveredOn: "2026-11-26", weeks: 4 },
          {},
          prisma,
          at,
        ),
      ]);
      expect(results.filter((r) => !r.alreadyRecorded)).toHaveLength(1);
      expect(new Set(results.map((r) => r.deliveredOn)).size).toBe(1);
    });

    it("un botón vencido o inexistente no sirve", async () => {
      const { deliveryToken } = await paidMonth();
      const later = new Date(paidAt.getTime() + 8 * DAY);
      expect(await getDeliveryView(deliveryToken, prisma, later)).toEqual({ state: "expired" });
      await expect(
        confirmDelivery(
          { token: deliveryToken, deliveredOn: "2026-11-25", weeks: 4 },
          {},
          prisma,
          later,
        ),
      ).rejects.toMatchObject({ constructor: DeliveryLinkUnavailableError, reason: "expired" });
      expect(await getDeliveryView("x".repeat(43), prisma, later)).toEqual({ state: "not_found" });
    });
  });

  describe("desde el panel, por bloques (Fase 10, DECISIONS A44)", () => {
    const at = (day: string) => new Date(`${day}T18:00:00Z`);

    async function customerWithMonth() {
      const paid = await paidMonth();
      const customerId = paid.contract.customerId;
      return {
        ...paid,
        customerId,
        /** Registra una entrega ese mismo día, viendo el último bloque. */
        async deliver(deliveredOn: DateString, weeks: number) {
          const latest = await latestBlock(customerId);
          await recordDeliveryFromPanel(
            { customerId, latestBlockId: latest?.id ?? null, deliveredOn, weeks },
            { ip: "203.0.113.7" },
            prisma,
            at(deliveredOn),
          );
          return (await latestBlock(customerId))!;
        },
      };
    }
    const latestBlock = (customerId: string) =>
      prisma.planBlock.findFirst({
        where: { customerId, removedAt: null },
        orderBy: [{ deliveredOn: "desc" }, { recordedAt: "desc" }],
      });
    const day = (value: Date | null) => value?.toISOString().slice(0, 10);

    it("registra el primer bloque desde el día de la entrega y audita el origen", async () => {
      const { deliver, servicePeriod, deliveryToken } = await customerWithMonth();
      const block = await deliver("2026-11-26", 3);
      expect([day(block.startsOn), day(block.endsOn), block.weeks]).toEqual([
        "2026-11-26",
        "2026-12-16",
        3,
      ]);
      expect(block.servicePeriodId).toBe(servicePeriod.id);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "plan.delivered" } });
      expect(audit).toMatchObject({
        actor: "ferro",
        ip: "203.0.113.7",
        metadata: { source: "panel", deliveredOn: "2026-11-26", weeks: 3, endsOn: "2026-12-16" },
      });
      // El botón del correo de ese mes muestra lo registrado.
      expect(await getDeliveryView(deliveryToken, prisma, at("2026-11-27"))).toMatchObject({
        state: "delivered",
      });
    });

    it("una entrega adelantada empieza al día siguiente del bloque vigente; una tardía, ese día", async () => {
      const { deliver } = await customerWithMonth();
      await deliver("2026-11-26", 3); // hasta el 16 de diciembre
      const early = await deliver("2026-12-14", 1);
      expect([day(early.startsOn), day(early.endsOn)]).toEqual(["2026-12-17", "2026-12-23"]);
      const late = await deliver("2026-12-28", 1);
      expect(day(late.startsOn)).toBe("2026-12-28");
    });

    it("rechaza fechas futuras, anteriores al pago o al bloque anterior, y clientes sin pagos", async () => {
      const { deliver, customerId } = await customerWithMonth();
      const record = (deliveredOn: DateString, latestBlockId: string | null) =>
        recordDeliveryFromPanel(
          { customerId, latestBlockId, deliveredOn, weeks: 4 },
          {},
          prisma,
          at("2026-11-27"),
        );
      await expect(record("2026-11-28", null)).rejects.toMatchObject({
        constructor: InvalidDeliveryDateError,
        reason: "future",
      });
      await expect(record("2026-11-23", null)).rejects.toMatchObject({ reason: "before_payment" });
      const block = await deliver("2026-11-26", 4);
      await expect(record("2026-11-25", block.id)).rejects.toMatchObject({
        reason: "before_previous",
      });
      await expect(
        recordDeliveryFromPanel(
          {
            customerId: "00000000-0000-4000-8000-000000000000",
            latestBlockId: null,
            deliveredOn: "2026-11-25",
            weeks: 4,
          },
          {},
          prisma,
          at("2026-11-27"),
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("dos registros al mismo tiempo dejan un solo bloque", async () => {
      const { customerId, deliveryToken } = await customerWithMonth();
      const record = () =>
        recordDeliveryFromPanel(
          { customerId, latestBlockId: null, deliveredOn: "2026-11-26", weeks: 4 },
          {},
          prisma,
          at("2026-11-26"),
        );
      const results = await Promise.allSettled([record(), record()]);
      expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: expect.any(StalePlanBlockError),
      });
      // El botón del correo, después: devuelve lo registrado sin crear otro.
      expect(
        await confirmDelivery(
          { token: deliveryToken, deliveredOn: "2026-11-26", weeks: 6 },
          {},
          prisma,
          at("2026-11-26"),
        ),
      ).toMatchObject({ alreadyRecorded: true, weeks: 4 });
      expect(await prisma.planBlock.count()).toBe(1);
    });

    it("corrige el bloque más reciente, recalcula sus días y audita antes y después", async () => {
      const { deliver } = await customerWithMonth();
      const first = await deliver("2026-11-26", 3);
      const second = await deliver("2026-12-14", 4);
      const correct = (blockId: string, deliveredOn: DateString, weeks: number) =>
        correctDelivery({ blockId, deliveredOn, weeks }, {}, prisma, at("2026-12-20"));

      await expect(correct(first.id, "2026-11-26", 5)).rejects.toBeInstanceOf(StalePlanBlockError);
      // El 18 ya había terminado el primero: ahora empieza el día de la entrega.
      expect(await correct(second.id, "2026-12-18", 2)).toMatchObject({
        startsOn: "2026-12-18",
        endsOn: "2026-12-31",
      });
      await expect(correct(second.id, "2026-11-25", 2)).rejects.toMatchObject({
        reason: "before_previous",
      });
      await expect(correct(second.id, "2026-12-21", 2)).rejects.toMatchObject({ reason: "future" });
      // Sin cambios no escribe nada.
      await correct(second.id, "2026-12-18", 2);
      const audits = await prisma.auditLog.findMany({ where: { action: "plan.corrected" } });
      expect(audits).toHaveLength(1);
      expect(audits[0]!.metadata).toMatchObject({
        before: { deliveredOn: "2026-12-14", weeks: 4, startsOn: "2026-12-17" },
        after: { deliveredOn: "2026-12-18", weeks: 2, startsOn: "2026-12-18" },
      });
    });

    it("completa la duración de una entrega anterior a la Fase 10", async () => {
      const { customerId, servicePeriod } = await customerWithMonth();
      const legacy = await prisma.planBlock.create({
        data: {
          customerId,
          programId: servicePeriod.programId,
          servicePeriodId: servicePeriod.id,
          deliveredOn: new Date("2026-11-26"),
          startsOn: new Date("2026-11-26"),
        },
      });
      expect(
        await correctDelivery(
          { blockId: legacy.id, deliveredOn: "2026-11-26", weeks: 4 },
          {},
          prisma,
          at("2026-12-20"),
        ),
      ).toMatchObject({ weeks: 4, endsOn: "2026-12-23" });
    });

    it("quita solo el más reciente: el anterior vuelve a serlo y el mes admite otra entrega", async () => {
      const { deliver, customerId, deliveryToken } = await customerWithMonth();
      const first = await deliver("2026-11-26", 1);
      const second = await deliver("2026-11-27", 1);
      const remove = (blockId: string) => removeDelivery({ blockId }, {}, prisma, at("2026-11-28"));
      await expect(remove(first.id)).rejects.toBeInstanceOf(StalePlanBlockError);
      await remove(second.id);
      await expect(remove(second.id)).rejects.toBeInstanceOf(StalePlanBlockError);
      expect((await latestBlock(customerId))!.id).toBe(first.id);
      await remove(first.id);
      expect(await getDeliveryView(deliveryToken, prisma, at("2026-11-28"))).toMatchObject({
        state: "valid",
      });
      // Se conservan en la BD, marcados como quitados.
      expect(await prisma.planBlock.count({ where: { removedAt: { not: null } } })).toBe(2);
      expect(await prisma.auditLog.count({ where: { action: "plan.removed" } })).toBe(2);
    });

    it("cada entrega se liga al mes pagado, y al programa, de su día", async () => {
      const { deliver, customerId, contract, servicePeriod } = await customerWithMonth();
      const other = await prisma.program.findUniqueOrThrow({ where: { slug: "hm-strength" } });
      const payment = await prisma.payment.create({
        data: {
          contractId: contract.id,
          method: "transfer",
          amount: "1200.00",
          currency: "MXN",
          status: "succeeded",
          paidAt: servicePeriod.endDate,
        },
      });
      const renewal = await prisma.servicePeriod.create({
        data: {
          contractId: contract.id,
          paymentId: payment.id,
          programId: other.id,
          sequence: 2,
          paidAt: servicePeriod.endDate, // 24 de diciembre
          startDate: servicePeriod.endDate,
          endDate: new Date("2027-01-24T16:00:00Z"),
        },
      });
      expect((await deliver("2026-12-23", 1)).servicePeriodId).toBe(servicePeriod.id);
      const block = await deliver("2026-12-28", 4);
      expect(block).toMatchObject({ servicePeriodId: renewal.id, programId: other.id });
      expect(block.customerId).toBe(customerId);
      // Corregir la fecha al mes anterior también corrige el programa.
      await correctDelivery(
        { blockId: block.id, deliveredOn: "2026-12-23", weeks: 4 },
        {},
        prisma,
        at("2026-12-29"),
      );
      expect(await latestBlock(customerId)).toMatchObject({
        programId: servicePeriod.programId,
      });
    });
  });

  it("el cron ya no manda recordatorios por cliente ni crea botones (DECISIONS B20 d)", async () => {
    await paidMonth();
    // Jueves 26 de noviembre, día hábil, con la entrega pendiente.
    await runDailyJobs(prisma, new Date("2026-11-26T15:00:00Z"));
    expect(await prisma.planDeliveryLink.count()).toBe(1);
  });

  it("startOfBusinessDay es la medianoche de Ciudad de México", () => {
    expect(startOfBusinessDay("2026-11-25").toISOString()).toBe("2026-11-25T06:00:00.000Z");
  });

  it("runDailyJobs vence pendientes, inicia meses programados y completa los terminados", async () => {
    const { contract } = await paidMonth();
    // Otro cliente con un pendiente que lleva 8 días sin actividad.
    await requestTransfer(
      {
        verifiedEmail: "luis@example.com",
        fullName: "Luis",
        whatsapp: "+525512345679",
        programSlug: "hm-run",
      },
      {},
      prisma,
      paidAt,
    );
    const result = await runDailyJobs(prisma, new Date(paidAt.getTime() + 8 * DAY));
    expect(result.expiredPending).toBe(1);
    expect(result.completed).toBe(0);
    const end = await runDailyJobs(prisma, new Date("2026-12-26T15:00:00Z"));
    expect(end.completed).toBe(1);
    expect((await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe(
      "completed",
    );
  });

  it("runDailyJobs activa un mes programado (pago tardío) cuando termina el anterior", async () => {
    const first = await paidMonth();
    // Ya no se paga por adelantado (A28), pero un pago tardío de un contrato que ya existía se
    // respeta (A20) y empieza cuando termina el mes vigente: del 24 dic al 24 ene.
    const december = new Date("2026-12-01T16:00:00Z");
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { email: "ana@example.com" },
    });
    const late = await createContract(
      { customerId: customer.id, programSlug: "hm-run", paymentType: "transfer" },
      prisma,
      december,
    );
    const { token } = await createTransferApproval(late.id, prisma, december);
    const second = await confirmTransfer({ token, pin: PIN }, {}, prisma, december, pinHash);
    expect(second.contract.status).toBe("scheduled");

    const result = await runDailyJobs(prisma, new Date("2026-12-24T17:00:00Z"));
    expect(result).toMatchObject({ scheduledActivated: 1, completed: 1 });
    const status = async (id: string) =>
      (await prisma.contract.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(first.contract.id)).toBe("completed");
    expect(await status(second.contract.id)).toBe("active");
  });
});
