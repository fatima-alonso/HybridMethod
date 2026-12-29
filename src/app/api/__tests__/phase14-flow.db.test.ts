import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { runDailyJobs } from "@/services/cron.service";
import { sendDailySummary } from "@/services/daily-summary.service";
import { EmailDeliveryError } from "@/services/email.service";
import { StaleTransferError } from "@/services/errors";
import {
  confirmTransferFromPanel,
  countPendingTransfers,
  listPanelTransfers,
} from "@/services/panel-transfers.service";
import { syncProgramCatalog } from "@/services/program.service";
import { createSession } from "@/services/session.service";
import { requestTransfer } from "@/services/transfer.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { createTransferLink } from "@/test/transfer-link";

/**
 * Fase 14 (RF-11, RF-12, RF-20, RF-28, DECISIONS B20, A49): transferencias en el panel (quién sale en
 * cada lista, confirmar con sesión y PIN, bloqueo por PIN) y resumen diario (quién cuenta, días sin
 * pendientes, festivos y que no se duplique).
 */

const mails = {
  pending: vi.fn(),
  confirmed: vi.fn(),
  welcome: vi.fn(),
  received: vi.fn(),
  summary: vi.fn(),
};
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendTransferPendingEmail: (input: unknown) => mails.pending(input),
  sendTransferConfirmedEmail: (input: unknown) => mails.confirmed(input),
  sendWelcomeEmail: (input: unknown) => mails.welcome(input),
  sendPaymentReceivedEmail: (input: unknown) => mails.received(input),
  sendDailySummaryEmail: (input: unknown) => mails.summary(input),
}));

const confirmRoute = await import("../panel/transfers/confirm/route");
const linkRoute = await import("../transfers/confirm/route");

const PIN = "482917";
const WRONG_PIN = "111222";
const DAY = 24 * 3600_000;

describe.skipIf(!testDatabaseUrl)("Fase 14 (transferencias y resumen) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let cookie: string;
  let pinHash: string;
  let ip = 0;

  beforeAll(async () => {
    pinHash = await hashApprovalPin(PIN, 4);
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.FERRO_APPROVAL_PIN_HASH = pinHash;
    resetConfigCache();
  });
  beforeEach(async () => {
    for (const mock of Object.values(mails))
      mock.mockReset().mockResolvedValue({ mode: "console" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    cookie = (await createSession({ subject: "panel:ferro", ttlMs: 3600_000 }, {}, prisma)).token;
  });
  afterAll(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.FERRO_APPROVAL_PIN_HASH;
    resetConfigCache();
    await prisma.$disconnect();
  });

  async function transfer(name = "ana", at = new Date(), extra: object = {}) {
    const { contract, program } = await requestTransfer(
      {
        verifiedEmail: `${name}@example.com`,
        fullName: `${name} Secreta`,
        whatsapp: "+525512345678",
        programSlug: "hm-run",
        ...extra,
      },
      {},
      prisma,
      at,
    );
    return {
      contract,
      body: {
        contractId: contract.id,
        programSlug: program.slug,
        amount: contract.amount.toFixed(2),
        pin: PIN,
      },
    };
  }

  async function post(
    body: object,
    options: { cookie?: string | null; contentType?: string } = {},
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const headers = new Headers({
      "content-type": options.contentType ?? "application/json",
      "x-forwarded-for": `10.14.0.${++ip % 250}`,
    });
    if (options.cookie !== null) headers.set("cookie", `hm_panel=${options.cookie ?? cookie}`);
    const response = await confirmRoute.POST(
      new NextRequest("http://localhost:3000/api/panel/transfers/confirm", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: await response.json() };
  }
  const statusOf = async (id: string) =>
    (await prisma.contract.findUniqueOrThrow({ where: { id } })).status;

  describe("listas", () => {
    it("separa por confirmar, vencidas y confirmadas, con los días esperando", async () => {
      const now = new Date("2026-11-24T16:00:00Z");
      const ago = (days: number) => new Date(now.getTime() - days * DAY);
      const paid = await transfer("paola", ago(10));
      await confirmTransferFromPanel(paid.body, {}, prisma, ago(9), pinHash);
      await transfer("vieja", ago(120));
      await transfer("vencida", ago(8));
      await transfer("beto", ago(3));
      // Ayer a las 23:00 en Ciudad de México: hace 1 día, aunque no hayan pasado 24 horas.
      await transfer("caro", new Date("2026-11-24T05:00:00Z"));
      await transfer("hoy", now);

      const list = await listPanelTransfers(prisma, now);
      expect(list.pending.map((row) => [row.customerEmail, row.daysWaiting])).toEqual([
        ["beto@example.com", 3],
        ["caro@example.com", 1],
        ["hoy@example.com", 0],
      ]);
      expect(list.pending[0]).toMatchObject({
        programName: "HM RUN",
        amount: "1200.00",
        amountLabel: "$1,200 MXN",
        hasProfile: false,
      });
      // Venció por inactividad aunque el cron no haya corrido; la de hace 120 días ya no se muestra.
      expect(list.expired.map((row) => row.customerEmail)).toEqual(["vencida@example.com"]);
      expect(list.confirmed).toMatchObject([
        { reference: paid.contract.reference, amountLabel: "$1,200 MXN", paidAt: ago(9) },
      ]);
      expect(await countPendingTransfers(prisma, now)).toBe(3);
    });

    it("no lista los contratos con tarjeta", async () => {
      const { contract } = await transfer();
      await prisma.contract.update({
        where: { id: contract.id },
        data: { paymentType: "one_time" },
      });
      expect(await listPanelTransfers(prisma)).toEqual({ pending: [], expired: [], confirmed: [] });
      expect(await countPendingTransfers(prisma)).toBe(0);
    });
  });

  describe("POST /api/panel/transfers/confirm", () => {
    it("con sesión y PIN activa el servicio, audita y manda los correos", async () => {
      const { contract, body } = await transfer();
      const link = await createTransferLink(contract.id, prisma, new Date());
      const result = await post(body);
      expect(result).toMatchObject({
        status: 200,
        body: { success: true, reference: contract.reference, status: "active" },
      });
      const payment = await prisma.payment.findFirstOrThrow({ include: { servicePeriod: true } });
      expect(payment).toMatchObject({ method: "transfer", status: "succeeded" });
      expect(payment.amount.toFixed(2)).toBe("1200.00");
      expect(payment.servicePeriod).not.toBeNull();
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: "transfer.approved" },
      });
      expect(audit).toMatchObject({ actor: "ferro", metadata: { source: "panel" } });
      for (const mock of [mails.confirmed, mails.welcome, mails.received]) {
        expect(mock).toHaveBeenCalledTimes(1);
      }
      expect(await statusOf(contract.id)).toBe("active");

      // El enlace de un correo anterior ya no sirve, y repetir no registra otro pago.
      const old = await linkRoute.POST(
        new NextRequest("http://localhost:3000/api/transfers/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: link, pin: PIN }),
        }),
      );
      expect(old.status).toBe(410);
      expect(await post(body)).toMatchObject({
        status: 409,
        body: { error: "contract_not_pending" },
      });
      expect(await prisma.payment.count()).toBe(1);
    });

    it("sin una sesión válida responde 401 sin datos ni intentos de PIN", async () => {
      const { contract, body } = await transfer();
      for (const bad of [null, "token-inventado"]) {
        const result = await post(body, { cookie: bad });
        expect(result).toMatchObject({ status: 401, body: { error: "session_required" } });
        expect(JSON.stringify(result.body)).not.toMatch(/Secreta|HM-20/);
      }
      expect(await statusOf(contract.id)).toBe("pending_payment");
      expect(await prisma.auditLog.count({ where: { action: "transfer.pin_failed" } })).toBe(0);
    });

    it("valida los datos y no existe la acción reject", async () => {
      const { contract, body } = await transfer();
      for (const bad of [{ pin: "" }, { pin: undefined }, { contractId: "x" }, { amount: 1200 }]) {
        expect((await post({ ...body, ...bad })).status).toBe(400);
      }
      expect((await post(body, { contentType: "text/plain" })).status).toBe(415);
      expect((await post({ ...body, contractId: crypto.randomUUID() })).status).toBe(404);
      expect((await post({ ...body, pin: WRONG_PIN, action: "reject" })).status).toBe(403);
      expect(await statusOf(contract.id)).toBe("pending_payment");
    });

    it("5 PIN incorrectos bloquean las confirmaciones 15 minutos, aunque el PIN ya sea correcto", async () => {
      const { contract, body } = await transfer();
      for (const remaining of [4, 3, 2, 1]) {
        expect(await post({ ...body, pin: WRONG_PIN })).toMatchObject({
          status: 403,
          body: { error: "invalid_pin", remainingAttempts: remaining },
        });
      }
      expect(await post({ ...body, pin: WRONG_PIN })).toMatchObject({
        status: 429,
        body: { error: "pin_locked", retryAfterSeconds: 900 },
      });
      expect((await post(body)).status).toBe(429);
      expect(await statusOf(contract.id)).toBe("pending_payment");
      const audit = await prisma.auditLog.findMany({ where: { action: "transfer.pin_failed" } });
      expect(audit).toHaveLength(5);
      expect(JSON.stringify(audit)).not.toContain(WRONG_PIN);

      const later = new Date(Date.now() + 16 * 60_000);
      await confirmTransferFromPanel(body, {}, prisma, later, pinHash);
      expect(await statusOf(contract.id)).toBe("active");
    });

    it("si el cliente cambió la contratación, no confirma ni gasta un intento", async () => {
      const { contract, body } = await transfer();
      await transfer("ana", new Date(), { programSlug: "hm-complete", pendingAction: "change" });
      expect(await post({ ...body, pin: WRONG_PIN })).toMatchObject({
        status: 409,
        body: { error: "stale_transfer" },
      });
      // Un importe distinto tampoco se acepta: nunca lo decide el navegador.
      expect((await post({ ...body, programSlug: "hm-complete", amount: "1.00" })).status).toBe(
        409,
      );
      // Cambió a tarjeta.
      await prisma.contract.update({
        where: { id: contract.id },
        data: { paymentType: "one_time" },
      });
      await expect(
        confirmTransferFromPanel(
          { ...body, programSlug: "hm-complete", amount: "1800.00" },
          {},
          prisma,
          new Date(),
          pinHash,
        ),
      ).rejects.toBeInstanceOf(StaleTransferError);
      expect(await prisma.payment.count()).toBe(0);
      expect(await prisma.auditLog.count({ where: { action: "transfer.pin_failed" } })).toBe(0);
    });

    it("dos confirmaciones a la vez (panel y enlace anterior) registran un solo pago", async () => {
      const { contract, body } = await transfer();
      const token = await createTransferLink(contract.id, prisma, new Date());
      const results = await Promise.all([
        post(body),
        post(body),
        linkRoute.POST(
          new NextRequest("http://localhost:3000/api/transfers/confirm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, pin: PIN }),
          }),
        ),
      ]);
      expect(results.filter((result) => result.status === 200)).toHaveLength(1);
      expect(results.every((result) => [200, 409, 410].includes(result.status))).toBe(true);
      expect(await prisma.payment.count()).toBe(1);
      expect(mails.confirmed).toHaveBeenCalledTimes(1);
    });

    it("confirma una vencida: el pago tardío se respeta y se audita (A20)", async () => {
      const { contract, body } = await transfer("ana", new Date(Date.now() - 10 * DAY));
      await runDailyJobs(prisma);
      expect(await statusOf(contract.id)).toBe("expired");
      expect((await listPanelTransfers(prisma)).expired).toHaveLength(1);
      expect((await post(body)).status).toBe(200);
      expect(await prisma.auditLog.count({ where: { action: "contract.paid_after_expiry" } })).toBe(
        1,
      );
    });

    it("si un correo falla, el pago queda registrado", async () => {
      mails.confirmed.mockRejectedValue(new Error("sin servicio"));
      const { contract, body } = await transfer();
      expect((await post(body)).status).toBe(200);
      expect(await statusOf(contract.id)).toBe("active");
      expect(
        await prisma.auditLog.count({ where: { action: "transfer.notification_failed" } }),
      ).toBe(1);
    });
  });

  describe("resumen diario", () => {
    // Martes 24 de noviembre de 2026, 8:05 en Ciudad de México.
    const tuesday = new Date("2026-11-24T14:05:00Z");
    const before = (days: number) => new Date(tuesday.getTime() - days * DAY);

    async function paidCustomer(name: string, { testsSent }: { testsSent: boolean }) {
      const { contract, body } = await transfer(name, before(4));
      await confirmTransferFromPanel(body, {}, prisma, before(4), pinHash);
      if (testsSent) {
        await prisma.initialTest.updateMany({
          where: { customerId: contract.customerId },
          data: { status: "submitted", submittedAt: before(3) },
        });
      }
    }

    it("cuenta quién necesita plan, quién espera pruebas y las transferencias por confirmar", async () => {
      await paidCustomer("ana", { testsSent: true });
      await paidCustomer("beto", { testsSent: false });
      await transfer("caro", before(1));
      await transfer("dora", before(2));
      await transfer("vencida", before(8)); // no cuenta
      const result = await runDailyJobs(prisma, tuesday);
      expect(result.summarySent).toBe(true);
      expect(mails.summary).toHaveBeenCalledExactlyOnceWith({
        needPlan: 1,
        waitingTests: 1,
        pendingTransfers: 2,
        date: "24 de noviembre de 2026",
        panelUrl: "http://localhost:3000/panel/clientes",
      });
      expect(await prisma.dailySummary.findMany()).toMatchObject([
        { needPlan: 1, waitingTests: 1, pendingTransfers: 2, sentAt: tuesday },
      ]);
    });

    it("el botón abre lo primero que Ferro puede resolver", async () => {
      const opened = async (at: Date) => {
        await sendDailySummary(prisma, at);
        return (mails.summary.mock.lastCall![0] as { panelUrl: string }).panelUrl;
      };
      await paidCustomer("beto", { testsSent: false });
      expect(await opened(tuesday)).toBe("http://localhost:3000/panel/clientes?filtro=pruebas");
      await transfer("caro", before(1));
      expect(await opened(new Date(tuesday.getTime() + DAY))).toBe(
        "http://localhost:3000/panel/transferencias",
      );
    });

    it("sin pendientes no manda nada ni deja registro", async () => {
      expect(await sendDailySummary(prisma, tuesday)).toBe(false);
      expect(mails.summary).not.toHaveBeenCalled();
      expect(await prisma.dailySummary.count()).toBe(0);
    });

    it("no sale en fin de semana ni en festivo, y sí el siguiente día hábil", async () => {
      // El sábado 14, el domingo 15 y el lunes 16 de noviembre (Revolución) no; el martes 17 sí.
      const day = (value: string) => new Date(`${value}T14:05:00Z`);
      await transfer("caro", day("2026-11-13"));
      const sent = [];
      for (const value of ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]) {
        sent.push(await sendDailySummary(prisma, day(value)));
      }
      expect(sent).toEqual([false, false, false, true]);
      expect(mails.summary).toHaveBeenCalledTimes(1);
    });

    it("no se duplica si el cron corre dos veces, ni a la vez; al otro día sale otro", async () => {
      await transfer("caro", before(1));
      const both = await Promise.all([
        sendDailySummary(prisma, tuesday),
        sendDailySummary(prisma, tuesday),
      ]);
      expect(both.sort()).toEqual([false, true]);
      expect(await sendDailySummary(prisma, new Date(tuesday.getTime() + 3600_000))).toBe(false);
      expect(mails.summary).toHaveBeenCalledTimes(1);
      expect(await sendDailySummary(prisma, new Date(tuesday.getTime() + DAY))).toBe(true);
    });

    it("si Resend lo rechaza se puede repetir ese día; otro fallo no se repite ni detiene el cron", async () => {
      await transfer("caro", before(1));
      mails.summary.mockRejectedValueOnce(new EmailDeliveryError("rechazado"));
      expect((await runDailyJobs(prisma, tuesday)).summarySent).toBe(false);
      expect(await prisma.dailySummary.count()).toBe(0);
      expect(await sendDailySummary(prisma, tuesday)).toBe(true);

      const wednesday = new Date(tuesday.getTime() + DAY);
      mails.summary.mockRejectedValueOnce(new TypeError("conexión cortada"));
      expect((await runDailyJobs(prisma, wednesday)).summarySent).toBe(false);
      expect(await sendDailySummary(prisma, wednesday)).toBe(false);
      expect(mails.summary).toHaveBeenCalledTimes(3);
      expect(await prisma.auditLog.count({ where: { action: "summary.failed" } })).toBe(2);
    });
  });
});
