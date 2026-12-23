import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resetConfigCache } from "@/lib/config";
import { runDailyJobs } from "@/services/cron.service";
import { recordDeliveryFromPanel } from "@/services/delivery.service";
import { EmailDeliveryError } from "@/services/email.service";
import {
  cancelInitialTestLinks,
  getInitialTestsView,
  submitInitialTests,
} from "@/services/initial-tests.service";
import { getPanelCustomer, listPanelCustomers } from "@/services/panel-customers.service";
import {
  sendPaidNotifications,
  sendRenewalNotifications,
} from "@/services/payment-notifications.service";
import { syncProgramCatalog } from "@/services/program.service";
import { createServicePeriod } from "@/services/service-period.service";
import { createSession } from "@/services/session.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { businessDate } from "@/utils/business-calendar";
import { addOneBusinessMonth } from "@/utils/service-period";

/**
 * Fase 13 (RF-14, RF-25, RF-27, DECISIONS A48): cuándo se piden las pruebas, los correos con el
 * enlace, el recordatorio único, "Esperando pruebas" en el panel y el borrado a los 12 meses.
 */

type TestsMail = {
  kind?: string;
  to: string;
  tests: { url: string; guide: unknown } | null;
};
const sendWelcomeEmail = vi.fn<(input: TestsMail) => Promise<unknown>>();
const sendTestsRequestEmail = vi.fn<(input: TestsMail) => Promise<unknown>>();
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendWelcomeEmail: (input: TestsMail) => sendWelcomeEmail(input),
  sendTestsRequestEmail: (input: TestsMail) => sendTestsRequestEmail(input),
}));

const emailRoute = await import("../panel/initial-tests/email/route");

const at = (day: string) => new Date(`${day}T16:00:00Z`);
const tokenOf = (mail: TestsMail) => mail.tests!.url.split("/pruebas/")[1]!;

describe.skipIf(!testDatabaseUrl)("Fase 13 (cuándo se piden las pruebas) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let customerId: string;
  let sequence = 0;

  beforeAll(() => {
    process.env.DATABASE_URL = testDatabaseUrl;
    resetConfigCache();
  });
  beforeEach(async () => {
    sendWelcomeEmail.mockReset().mockResolvedValue({ mode: "console" });
    sendTestsRequestEmail.mockReset().mockResolvedValue({ mode: "console" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    const customer = await prisma.customer.create({
      data: { fullName: "Ana López", email: "ana@example.com", whatsapp: "+525512345678" },
    });
    customerId = customer.id;
  });
  afterAll(async () => {
    delete process.env.DATABASE_URL;
    resetConfigCache();
    await prisma.$disconnect();
  });

  /** Un mes pagado como lo registran los servicios, con sus correos. */
  async function pay(slug: string, day: string | Date, renewal = false) {
    const paidAt = typeof day === "string" ? at(day) : day;
    const program = await prisma.program.findUniqueOrThrow({ where: { slug } });
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    const money = { amount: program.monthlyPrice, currency: "MXN" };
    const dates = { serviceStartDate: paidAt, serviceEndDate: addOneBusinessMonth(paidAt) };
    const contract = await prisma.contract.create({
      data: {
        reference: `HM-2026-${String(130_000 + (sequence += 1))}`,
        customerId,
        programId: program.id,
        paymentType: "one_time",
        status: "active",
        ...dates,
        ...money,
      },
    });
    const payment = await prisma.payment.create({
      data: {
        contractId: contract.id,
        method: "stripe_one_time",
        status: "succeeded",
        paidAt,
        ...money,
      },
    });
    const servicePeriod = await createServicePeriod(
      { contract, payment, paidAt, ...dates },
      prisma,
    );
    const input = {
      contract,
      customer,
      program,
      servicePeriod,
      amount: "1200.00" as const,
      currency: "MXN",
    };
    if (renewal) await sendRenewalNotifications(input, prisma);
    else {
      await sendPaidNotifications(
        { ...input, method: "stripe_one_time", failureAuditAction: "payment.notification_failed" },
        prisma,
      );
    }
    return servicePeriod.initialTestId !== null;
  }
  const lists = async (now: Date) => {
    const { counts, rows } = await listPanelCustomers({ filter: "todos" }, prisma, now);
    return { pendientes: counts.pendientes, pruebas: counts.pruebas, row: rows[0]! };
  };
  const submit = (token: string, now: Date) =>
    submitInitialTests(
      { token, results: { run5kTime: "25:30", run5kDate: businessDate(now) }, comment: null },
      {},
      prisma,
      now,
    );

  it("se piden al llegar, al cambiar de programa y al regresar tras un mes; no al renovar", async () => {
    expect(await pay("hm-run", "2026-01-10")).toBe(true);
    expect(await pay("hm-run", "2026-02-10")).toBe(false);
    // Una pausa de menos de un mes tampoco.
    expect(await pay("hm-run", "2026-03-25")).toBe(false);
    expect(await pay("hm-strength", "2026-04-25")).toBe(true);
    expect(await pay("hm-strength", "2026-06-24")).toBe(false);
    expect(await pay("hm-strength", "2026-08-24")).toBe(true);
    expect(sendWelcomeEmail.mock.calls.map(([mail]) => mail.tests !== null)).toEqual([
      true,
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it("la bienvenida lleva un enlace que abre el formulario del programa", async () => {
    await pay("hm-run", new Date());
    const [mail] = sendWelcomeEmail.mock.calls[0]!;
    expect(await getInitialTestsView(tokenOf(mail), prisma)).toMatchObject({
      state: "found",
      form: { program: "hm-run", editable: true, submittedAt: null },
    });
    const audit = await prisma.auditLog.findMany();
    expect(audit).toMatchObject([
      { action: "tests.link_created", actor: "system", metadata: { email: "welcome" } },
    ]);
    expect(JSON.stringify(audit)).not.toContain(tokenOf(mail));
  });

  it("si la bienvenida falla, las pruebas quedan pedidas y el fallo en la bitácora", async () => {
    sendWelcomeEmail.mockRejectedValue(new EmailDeliveryError("no"));
    expect(await pay("hm-run", new Date())).toBe(true);
    expect((await lists(new Date())).pruebas).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "payment.notification_failed" } })).toBe(
      1,
    );
  });

  it("al renovar con otro programa manda las pruebas del nuevo; sin cambio, nada", async () => {
    await pay("hm-run", "2026-11-10");
    await pay("hm-run", "2026-12-10", true);
    expect(sendTestsRequestEmail).not.toHaveBeenCalled();
    await pay("hm-complete", "2027-01-10", true);
    expect(sendTestsRequestEmail).toHaveBeenCalledTimes(1);
    expect(sendTestsRequestEmail.mock.calls[0]![0]).toMatchObject({
      kind: "program_change",
      to: "ana@example.com",
      programName: "HM COMPLETE",
    });
  });

  it("un cliente nuevo espera sus pruebas y pasa a pendiente de plan al enviarlas", async () => {
    // Viernes 4 de diciembre.
    await pay("hm-run", "2026-12-04");
    expect(await lists(at("2026-12-04"))).toMatchObject({
      pendientes: 0,
      pruebas: 1,
      row: { active: true, testsWaitingDays: 0 },
    });
    expect((await lists(at("2026-12-11"))).row.testsWaitingDays).toBe(5);

    await prisma.initialTestLink.updateMany({ data: { expiresAt: at("2027-01-30") } });
    await submit(tokenOf(sendWelcomeEmail.mock.calls[0]![0]), at("2026-12-11"));
    // La espera de su plan cuenta desde que llegaron las pruebas, no desde el pago.
    expect(await lists(at("2026-12-14"))).toMatchObject({
      pendientes: 1,
      pruebas: 0,
      row: { testsWaitingDays: null, plan: { kind: "none", daysWaiting: 1 } },
    });
  });

  it("sale de la lista al terminar su mes sin enviarlas; si renueva, sigue esperando", async () => {
    await pay("hm-run", "2026-11-10");
    expect((await lists(at("2026-12-09"))).pruebas).toBe(1);
    expect(await lists(at("2026-12-11"))).toMatchObject({ pendientes: 0, pruebas: 0 });
    await pay("hm-run", "2026-12-10");
    expect((await lists(at("2026-12-11"))).pruebas).toBe(1);
  });

  it("también sale si recibe su plan o si Ferro cancela el enlace", async () => {
    const now = new Date();
    await pay("hm-run", new Date(now.getTime() - 3600_000));
    await cancelInitialTestLinks({ customerId }, {}, prisma, now);
    expect(await lists(now)).toMatchObject({ pendientes: 1, pruebas: 0 });

    await prisma.initialTest.updateMany({ data: { cancelledAt: null } });
    expect(await lists(now)).toMatchObject({ pendientes: 0, pruebas: 1 });
    await recordDeliveryFromPanel(
      { customerId, latestBlockId: null, deliveredOn: businessDate(now), weeks: 4 },
      {},
      prisma,
    );
    expect(await lists(now)).toMatchObject({ pendientes: 0, pruebas: 0 });
    expect((await getPanelCustomer(customerId, prisma, now))!.tests.pending).toBeNull();
  });

  it("en un cambio de programa, el plan toca con las pruebas enviadas y el bloque por terminar", async () => {
    await pay("hm-strength", "2026-11-10");
    await recordDeliveryFromPanel(
      { customerId, latestBlockId: null, deliveredOn: "2026-11-12", weeks: 5 },
      {},
      prisma,
      at("2026-11-12"),
    );
    await pay("hm-run", "2026-12-10");
    // Su bloque termina el 16 de diciembre. Sin pruebas no está pendiente, ni cuando ya terminó.
    expect(await lists(at("2026-12-17"))).toMatchObject({ pendientes: 0, pruebas: 1 });
    await submit(tokenOf(sendWelcomeEmail.mock.calls[1]![0]), at("2026-12-10"));
    expect(await lists(at("2026-12-10"))).toMatchObject({
      pendientes: 0,
      pruebas: 0,
      row: { plan: { kind: "covered" } },
    });
    expect(await lists(at("2026-12-17"))).toMatchObject({ pendientes: 1, pruebas: 0 });
  });

  it("un cliente que pagó antes de la Fase 13 sigue en pendientes: nunca se le pidieron", async () => {
    await pay("hm-run", "2026-12-04");
    await prisma.initialTest.deleteMany();
    expect(await lists(at("2026-12-07"))).toMatchObject({ pendientes: 1, pruebas: 0 });
  });

  describe("recordatorio", () => {
    const remind = async (day: string) => (await runDailyJobs(prisma, at(day))).testsReminded;

    it("sale una sola vez, a los 2 días naturales del pago", async () => {
      await pay("hm-run", "2026-12-04");
      expect(await remind("2026-12-05")).toBe(0);
      const both = await Promise.all([remind("2026-12-06"), remind("2026-12-06")]);
      expect(both.sort()).toEqual([0, 1]);
      expect(await remind("2026-12-07")).toBe(0);
      expect(sendTestsRequestEmail).toHaveBeenCalledTimes(1);
      const [mail] = sendTestsRequestEmail.mock.calls[0]!;
      expect(mail).toMatchObject({ kind: "reminder", to: "ana@example.com" });
      expect(await getInitialTestsView(tokenOf(mail), prisma, at("2026-12-06"))).toMatchObject({
        state: "found",
      });
    });

    it("no le llega a quien ya las envió, a quien Ferro se las canceló ni sin mes pagado", async () => {
      await pay("hm-run", "2026-12-04");
      const reset = (data: { submittedAt?: Date | null; status?: "draft" | "submitted" }) =>
        prisma.initialTest.updateMany({ data: { cancelledAt: null, ...data } });
      await reset({ submittedAt: at("2026-12-05"), status: "submitted" });
      expect(await remind("2026-12-06")).toBe(0);
      await reset({ submittedAt: null, status: "draft" });
      await cancelInitialTestLinks({ customerId }, {}, prisma, at("2026-12-05"));
      expect(await remind("2026-12-06")).toBe(0);
      await reset({});
      expect(await remind("2027-01-05")).toBe(0);
      expect(await remind("2026-12-06")).toBe(1);
    });

    it("si Resend lo rechaza, se intenta al día siguiente; un fallo dudoso no se repite", async () => {
      await pay("hm-run", "2026-12-04");
      sendTestsRequestEmail.mockRejectedValueOnce(new EmailDeliveryError("no"));
      expect(await remind("2026-12-06")).toBe(0);
      sendTestsRequestEmail.mockRejectedValueOnce(new Error("timeout"));
      expect(await remind("2026-12-07")).toBe(0);
      expect(await remind("2026-12-08")).toBe(0);
      expect(sendTestsRequestEmail).toHaveBeenCalledTimes(2);
      expect(await prisma.auditLog.count({ where: { action: "tests.reminder_failed" } })).toBe(2);
    });
  });

  it("borra las pruebas 12 meses después del último mes pagado, sin tocar lo demás", async () => {
    await pay("hm-run", "2026-01-10");
    await pay("hm-run", "2026-02-10");
    const purge = async (day: string) => (await runDailyJobs(prisma, at(day))).testsPurged;
    expect(await purge("2027-03-09")).toBe(0);
    expect(await purge("2027-03-10")).toBe(1);
    expect(await purge("2027-03-10")).toBe(0);
    expect(await prisma.initialTest.count()).toBe(0);
    expect(await prisma.initialTestLink.count()).toBe(0);
    expect(await prisma.servicePeriod.count()).toBe(2);
    expect(await prisma.auditLog.findMany({ where: { action: "tests.purged" } })).toMatchObject([
      { entityId: customerId, metadata: { tests: 1 } },
    ]);
  });

  describe("POST /api/panel/initial-tests/email", () => {
    let cookie: string;
    beforeEach(async () => {
      cookie = (await createSession({ subject: "panel:ferro", ttlMs: 3600_000 }, {}, prisma)).token;
    });
    async function send(withSession = true) {
      const response = await emailRoute.POST(
        new NextRequest("http://localhost:3000/api/panel/initial-tests/email", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(withSession ? { cookie: `hm_panel=${cookie}` } : {}),
          },
          body: JSON.stringify({ customerId }),
        }),
      );
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    }

    it("manda otro enlace a las mismas pruebas, sin devolverlo al navegador", async () => {
      await pay("hm-run", new Date());
      expect((await send(false)).status).toBe(401);
      expect(sendTestsRequestEmail).not.toHaveBeenCalled();
      const { status, body } = await send();
      expect(status).toBe(200);
      const [mail] = sendTestsRequestEmail.mock.calls[0]!;
      expect(mail).toMatchObject({ kind: "request", to: "ana@example.com" });
      expect(JSON.stringify(body)).not.toContain("pruebas/");
      expect(await prisma.initialTest.count()).toBe(1);

      await submit(tokenOf(mail), new Date());
      expect(await send()).toMatchObject({ status: 409, body: { error: "already_submitted" } });
    });

    it("después de cancelar, vuelve a esperarlas; sin mes vigente no manda nada", async () => {
      await pay("hm-run", new Date());
      await cancelInitialTestLinks({ customerId }, {}, prisma);
      expect((await send()).status).toBe(200);
      expect((await lists(new Date())).pruebas).toBe(1);
      await prisma.servicePeriod.updateMany({ data: { endDate: new Date() } });
      expect(await send()).toMatchObject({ status: 409, body: { error: "no_current_month" } });
    });

    it("avisa si el correo no sale y limita los envíos por cliente", async () => {
      await pay("hm-run", new Date());
      sendTestsRequestEmail.mockRejectedValueOnce(new EmailDeliveryError("no"));
      expect(await send()).toMatchObject({ status: 502, body: { error: "email_failed" } });
      for (let i = 0; i < 4; i += 1) expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(429);
    });
  });
});
