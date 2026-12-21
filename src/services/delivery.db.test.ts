import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

import { DeliveryLinkUnavailableError, InvalidDeliveryDateError, NotFoundError } from "./errors";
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
const { confirmDelivery, getDeliveryView, recordDeliveryFromPanel } =
  await import("./delivery.service");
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
        defaultDate: "2026-11-26",
        details: {
          customerName: "Ana López",
          programName: "HM RUN",
          minDate: "2026-11-24",
          maxDate: "2026-11-26",
        },
      });
      await getDeliveryView(deliveryToken, prisma, at);
      expect((await prisma.servicePeriod.findFirstOrThrow()).planDeliveredOn).toBeNull();
    });

    it("guarda la fecha elegida, marca el botón y audita", async () => {
      const { deliveryToken, servicePeriod } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      const result = await confirmDelivery(
        { token: deliveryToken, deliveredOn: "2026-11-25" },
        { ip: "203.0.113.9", userAgent: "vitest" },
        prisma,
        at,
      );
      expect(result).toEqual({ deliveredOn: "2026-11-25", alreadyRecorded: false });
      const period = await prisma.servicePeriod.findUniqueOrThrow({
        where: { id: servicePeriod.id },
        include: { deliveryLinks: true, contract: true },
      });
      expect(period.planDeliveredOn?.toISOString().slice(0, 10)).toBe("2026-11-25");
      expect(period.deliveryRecordedAt).toEqual(at);
      expect(period.deliveryLinks[0]!.usedAt).toEqual(at);
      // Solo es referencia: el contrato y su periodo no cambian.
      expect(period.contract.status).toBe("active");
      expect(period.startDate).toEqual(paidAt);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "plan.delivered" } });
      expect(audit).toMatchObject({
        actor: "ferro",
        ip: "203.0.113.9",
        entityId: servicePeriod.id,
      });
      expect(await getDeliveryView(deliveryToken, prisma, at)).toMatchObject({
        state: "delivered",
        deliveredOn: "2026-11-25",
      });
    });

    it("rechaza una fecha futura o anterior al pago", async () => {
      const { deliveryToken } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      await expect(
        confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-28" }, {}, prisma, at),
      ).rejects.toMatchObject({ constructor: InvalidDeliveryDateError, reason: "future" });
      await expect(
        confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-23" }, {}, prisma, at),
      ).rejects.toMatchObject({ reason: "before_payment" });
      expect((await prisma.servicePeriod.findFirstOrThrow()).planDeliveredOn).toBeNull();
    });

    it("una segunda vez (con este u otro botón) devuelve la fecha ya registrada sin cambiarla", async () => {
      const { deliveryToken } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      await confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-25" }, {}, prisma, at);
      const again = await confirmDelivery(
        { token: deliveryToken, deliveredOn: "2026-11-27" },
        {},
        prisma,
        at,
      );
      expect(again).toEqual({ deliveredOn: "2026-11-25", alreadyRecorded: true });
      expect(await prisma.auditLog.count({ where: { action: "plan.delivered" } })).toBe(1);
    });

    it("dos botones del mismo mes al mismo tiempo registran una sola fecha", async () => {
      const { deliveryToken, servicePeriod } = await paidMonth();
      const { createPlanDeliveryLink } = await import("./delivery-link");
      const other = await createPlanDeliveryLink(servicePeriod.id, prisma, paidAt);
      const at = new Date("2026-11-27T18:00:00Z");
      const results = await Promise.all([
        confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-25" }, {}, prisma, at),
        confirmDelivery({ token: other.token, deliveredOn: "2026-11-26" }, {}, prisma, at),
      ]);
      expect(results.filter((r) => !r.alreadyRecorded)).toHaveLength(1);
      expect(new Set(results.map((r) => r.deliveredOn)).size).toBe(1);
    });

    it("un botón vencido o inexistente no sirve", async () => {
      const { deliveryToken } = await paidMonth();
      const later = new Date(paidAt.getTime() + 8 * DAY);
      expect(await getDeliveryView(deliveryToken, prisma, later)).toEqual({ state: "expired" });
      await expect(
        confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-25" }, {}, prisma, later),
      ).rejects.toMatchObject({ constructor: DeliveryLinkUnavailableError, reason: "expired" });
      expect(await getDeliveryView("x".repeat(43), prisma, later)).toEqual({ state: "not_found" });
    });
  });

  describe("desde el panel (Fase 9, DECISIONS A43)", () => {
    it("registra la fecha del mes, sin botón, y audita el origen", async () => {
      const { servicePeriod } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      const result = await recordDeliveryFromPanel(
        { servicePeriodId: servicePeriod.id, deliveredOn: "2026-11-26" },
        { ip: "203.0.113.7", userAgent: "vitest" },
        prisma,
        at,
      );
      expect(result).toEqual({ deliveredOn: "2026-11-26", alreadyRecorded: false });
      const period = await prisma.servicePeriod.findUniqueOrThrow({
        where: { id: servicePeriod.id },
        include: { deliveryLinks: true },
      });
      expect(period.planDeliveredOn?.toISOString().slice(0, 10)).toBe("2026-11-26");
      expect(period.deliveryLinks.every((link) => link.usedAt === null)).toBe(true);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "plan.delivered" } });
      expect(audit).toMatchObject({ actor: "ferro", ip: "203.0.113.7" });
      expect(audit.metadata).toMatchObject({ source: "panel", deliveredOn: "2026-11-26" });
    });

    it("valida la fecha, respeta una entrega ya registrada y rechaza un mes inexistente", async () => {
      const { servicePeriod, deliveryToken } = await paidMonth();
      const at = new Date("2026-11-27T18:00:00Z");
      const input = (deliveredOn: string) => ({
        servicePeriodId: servicePeriod.id,
        deliveredOn: deliveredOn as `${number}-${number}-${number}`,
      });
      await expect(
        recordDeliveryFromPanel(input("2026-11-28"), {}, prisma, at),
      ).rejects.toMatchObject({ constructor: InvalidDeliveryDateError, reason: "future" });
      await expect(
        recordDeliveryFromPanel(input("2026-11-23"), {}, prisma, at),
      ).rejects.toMatchObject({ reason: "before_payment" });
      await confirmDelivery({ token: deliveryToken, deliveredOn: "2026-11-25" }, {}, prisma, at);
      expect(await recordDeliveryFromPanel(input("2026-11-27"), {}, prisma, at)).toEqual({
        deliveredOn: "2026-11-25",
        alreadyRecorded: true,
      });
      await expect(
        recordDeliveryFromPanel(
          { servicePeriodId: "00000000-0000-4000-8000-000000000000", deliveredOn: "2026-11-25" },
          {},
          prisma,
          at,
        ),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  it("el cron ya no manda recordatorios por cliente ni crea botones (DECISIONS B20 d)", async () => {
    await paidMonth();
    // Jueves 26 de noviembre, día hábil, con la entrega pendiente.
    await runDailyJobs(prisma, new Date("2026-11-26T15:00:00Z"));
    expect(await prisma.planDeliveryLink.count()).toBe(1);
    expect((await prisma.servicePeriod.findFirstOrThrow()).lastReminderAt).toBeNull();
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
