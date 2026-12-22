import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { getPanelCustomer } from "@/services/panel-customers.service";
import { syncProgramCatalog } from "@/services/program.service";
import { createSession } from "@/services/session.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { addOneBusinessMonth } from "@/utils/service-period";

/**
 * Fase 11 a través de las rutas (RF-26, DECISIONS A45, SDD §7.9): registrar y enviar el plan en PDF,
 * reenviarlo, el correo que falla, el PIN y su bloqueo temporal, y los archivos no válidos.
 */

const sendPlanDeliveryEmail = vi.fn();
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendPlanDeliveryEmail: (...args: unknown[]) => sendPlanDeliveryEmail(...args),
}));

const emailRoute = await import("../panel/deliveries/email/route");
const resendRoute = await import("../panel/deliveries/resend/route");
const deliveriesRoute = await import("../panel/deliveries/route");

const PIN = "482917";
const PDF = "%PDF-1.7\nplan de Ana\n%%EOF\n";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());

describe.skipIf(!testDatabaseUrl)("API de la Fase 11 (envío del plan) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let customerId: string;
  let cookie: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.FERRO_APPROVAL_PIN_HASH = await hashApprovalPin(PIN, 4);
    process.env.FERRO_WHATSAPP_NUMBER = "5215512345678";
    resetConfigCache();
  });
  beforeEach(async () => {
    sendPlanDeliveryEmail.mockReset().mockResolvedValue({ mode: "console" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    const program = await prisma.program.findUniqueOrThrow({ where: { slug: "hm-run" } });
    const customer = await prisma.customer.create({
      data: { fullName: "Ana Secreta", email: "ana@example.com", whatsapp: "+525512345678" },
    });
    const paidAt = new Date(Date.now() - 2 * 24 * 3600_000);
    const contract = await prisma.contract.create({
      data: {
        reference: "HM-2026-001101",
        customerId: customer.id,
        programId: program.id,
        paymentType: "one_time",
        status: "active",
        amount: program.monthlyPrice,
        currency: "MXN",
        serviceStartDate: paidAt,
        serviceEndDate: addOneBusinessMonth(paidAt),
      },
    });
    const payment = await prisma.payment.create({
      data: {
        contractId: contract.id,
        method: "stripe_one_time",
        amount: program.monthlyPrice,
        currency: "MXN",
        status: "succeeded",
        paidAt,
      },
    });
    await prisma.servicePeriod.create({
      data: {
        contractId: contract.id,
        paymentId: payment.id,
        programId: program.id,
        sequence: 1,
        paidAt,
        startDate: paidAt,
        endDate: addOneBusinessMonth(paidAt),
      },
    });
    customerId = customer.id;
    cookie = (await createSession({ subject: "panel:ferro", ttlMs: 3600_000 }, {}, prisma)).token;
  });
  afterAll(async () => {
    delete process.env.FERRO_APPROVAL_PIN_HASH;
    delete process.env.FERRO_WHATSAPP_NUMBER;
    resetConfigCache();
    await prisma.$disconnect();
  });

  type Options = {
    file?: string | Uint8Array<ArrayBuffer> | null;
    headers?: Record<string, string>;
    cookie?: string | null;
  };
  async function send(
    route: { POST: (request: NextRequest) => Promise<Response> },
    data: unknown,
    options: Options = {},
  ) {
    const form = new FormData();
    form.set("data", JSON.stringify(data));
    const file = options.file === undefined ? PDF : options.file;
    if (file !== null) form.set("file", new File([file], "Plan Ana.pdf"));
    const headers = new Headers(options.headers ?? { "x-hm-panel": "1" });
    if (options.cookie !== null) headers.set("cookie", `hm_panel=${options.cookie ?? cookie}`);
    const response = await route.POST(
      new NextRequest("http://localhost:3000/api/panel/deliveries/x", {
        method: "POST",
        headers,
        body: form,
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }
  const delivery = (overrides: Record<string, unknown> = {}) => ({
    customerId,
    latestBlockId: null,
    deliveredOn: today(),
    weeks: 4,
    message: "Con todo",
    pin: PIN,
    ...overrides,
  });
  const latestBlock = async () => (await getPanelCustomer(customerId, prisma))!.blocks[0]!;

  it("registra la entrega y envía el PDF al correo del cliente; la ficha muestra fecha y archivo", async () => {
    expect(await send(emailRoute, delivery({ message: " Hola\r\nAna " }))).toMatchObject({
      status: 200,
      body: { success: true, emailed: true, weeks: 4 },
    });
    expect(sendPlanDeliveryEmail).toHaveBeenCalledTimes(1);
    const sent = sendPlanDeliveryEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      to: "ana@example.com",
      customerName: "Ana Secreta",
      programName: "HM RUN",
      weeks: 4,
      message: "Hola\nAna",
      fileName: "Plan Ana.pdf",
    });
    expect(new TextDecoder().decode(sent.pdf as Uint8Array)).toBe(PDF);
    expect(sent.whatsappUrl).toMatch(/^https:\/\/wa\.me\/5215512345678\?text=/);

    expect((await latestBlock()).email).toEqual({
      sent: { at: expect.any(Date) as Date, fileName: "Plan Ana.pdf" },
      problem: null,
    });
    const audit = await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(audit.map((entry) => entry.action)).toEqual(["plan.delivered", "plan.emailed"]);
    // Ni el mensaje ni el contenido del plan quedan guardados.
    const stored = JSON.stringify([audit, await prisma.planEmail.findMany()]);
    expect(stored).not.toContain("Hola");
    expect(stored).not.toContain("plan de Ana");
  });

  it("si el correo falla, la entrega queda registrada, la ficha avisa y se puede intentar de nuevo", async () => {
    sendPlanDeliveryEmail.mockRejectedValue(new Error("sin servicio"));
    expect(await send(emailRoute, delivery())).toMatchObject({
      status: 200,
      body: { emailed: false },
    });
    const block = await latestBlock();
    expect(block).toMatchObject({ weeks: 4, email: { sent: null, problem: "failed" } });

    const retry = { blockId: block.id, message: "", pin: PIN };
    expect(await send(resendRoute, retry)).toMatchObject({
      status: 502,
      body: { error: "email_failed" },
    });
    sendPlanDeliveryEmail.mockResolvedValue({ mode: "console" });
    expect(await send(resendRoute, retry)).toMatchObject({ status: 200, body: { emailed: true } });
    expect(sendPlanDeliveryEmail.mock.lastCall![0]).toMatchObject({ message: null });
    expect((await latestBlock()).email).toMatchObject({
      sent: { fileName: "Plan Ana.pdf" },
      problem: null,
    });
    expect(await prisma.planBlock.count()).toBe(1);
    expect(await prisma.planEmail.count()).toBe(3);
    expect(await prisma.auditLog.count({ where: { action: "plan.email_failed" } })).toBe(2);

    // Un reenvío que falla después de uno que salió conserva la fecha del que sí llegó.
    sendPlanDeliveryEmail.mockRejectedValue(new Error("sin servicio"));
    await send(resendRoute, retry);
    expect((await latestBlock()).email).toMatchObject({
      sent: { fileName: "Plan Ana.pdf" },
      problem: "failed",
    });
  });

  it("un intento sin resultado (el servidor se detuvo) aparece como no confirmado", async () => {
    await send(emailRoute, delivery());
    await prisma.planEmail.updateMany({ data: { sentAt: null } });
    expect((await latestBlock()).email).toEqual({ sent: null, problem: "unconfirmed" });
  });

  it("con el PIN incorrecto no registra ni envía; tras 5 bloquea los envíos, no el resto del panel", async () => {
    const wrong = delivery({ pin: "999999" });
    for (const remaining of [4, 3, 2, 1]) {
      expect(await send(emailRoute, wrong)).toMatchObject({
        status: 403,
        body: { error: "invalid_pin", remainingAttempts: remaining },
      });
    }
    expect(await send(emailRoute, wrong)).toMatchObject({
      status: 429,
      body: { error: "pin_locked", retryAfterSeconds: 900 },
    });
    // Bloqueado aunque el PIN ya sea el correcto, también para reenviar.
    expect((await send(emailRoute, delivery())).status).toBe(429);
    expect((await send(resendRoute, { blockId: UNKNOWN_ID, message: "", pin: PIN })).status).toBe(
      429,
    );
    expect(sendPlanDeliveryEmail).not.toHaveBeenCalled();
    expect(await prisma.planBlock.count()).toBe(0);
    const audit = await prisma.auditLog.findMany({ where: { action: "plan.pin_failed" } });
    expect(audit).toHaveLength(5);
    expect(JSON.stringify(audit)).not.toContain("999999");

    // Registrar la entrega sin enviarla sigue funcionando.
    const { status } = await deliveriesRoute.POST(
      new NextRequest("http://localhost:3000/api/panel/deliveries", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `hm_panel=${cookie}` },
        body: JSON.stringify({ customerId, latestBlockId: null, deliveredOn: today(), weeks: 4 }),
      }),
    );
    expect(status).toBe(200);

    // A los 15 minutos se abre solo.
    await prisma.rateLimitBucket.updateMany({
      data: { windowStart: new Date(Date.now() - 15 * 60_000 - 1000) },
    });
    const { id: blockId } = await latestBlock();
    expect((await send(resendRoute, { blockId, message: "", pin: PIN })).status).toBe(200);
  });

  it("rechaza archivos que no son PDF, vacíos o de más de 4 MB, sin gastar intentos de PIN", async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1).fill(32);
    big.set(new TextEncoder().encode("%PDF-1.7"));
    big.set(new TextEncoder().encode("%%EOF"), big.length - 5);
    const wrongPin = delivery({ pin: "999999" });
    for (const [file, status, error] of [
      [null, 400, "invalid_file"],
      ["", 400, "invalid_file"],
      ["<html>no soy un PDF</html>", 422, "invalid_file"],
      [big, 413, "file_too_large"],
    ] as const) {
      expect(await send(emailRoute, wrongPin, { file })).toMatchObject({
        status,
        body: { error },
      });
    }
    // El tamaño declarado se revisa antes de leer el cuerpo.
    expect(
      (
        await send(emailRoute, wrongPin, {
          headers: { "x-hm-panel": "1", "content-length": "900000000" },
        })
      ).status,
    ).toBe(413);
    // Justo 4 MB sí pasa.
    const exact = big.slice(1);
    exact.set(new TextEncoder().encode("%PDF-1.7"));
    expect((await send(emailRoute, delivery(), { file: exact })).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: "plan.pin_failed" } })).toBe(0);
  });

  it("sin sesión responde 401; sin el encabezado del panel, 415; valida los datos", async () => {
    for (const route of [emailRoute, resendRoute]) {
      for (const bad of [null, "token-inventado"]) {
        expect(await send(route, delivery(), { cookie: bad })).toMatchObject({
          status: 401,
          body: { error: "session_required" },
        });
      }
      expect((await send(route, delivery(), { headers: {} })).status).toBe(415);
      expect((await send(route, {})).status).toBe(400);
    }
    expect((await send(emailRoute, delivery({ message: "x".repeat(1001) }))).status).toBe(400);
    expect((await send(emailRoute, delivery({ deliveredOn: "2099-01-01" }))).status).toBe(422);
    expect(sendPlanDeliveryEmail).not.toHaveBeenCalled();
    expect(await prisma.planEmail.count()).toBe(0);
  });

  it("un doble clic no registra ni envía dos veces; solo se reenvía la última entrega con duración", async () => {
    const results = await Promise.all([send(emailRoute, delivery()), send(emailRoute, delivery())]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(sendPlanDeliveryEmail).toHaveBeenCalledTimes(1);

    const { id: first } = await latestBlock();
    const resend = (blockId: string) => send(resendRoute, { blockId, message: "", pin: PIN });
    expect((await send(emailRoute, delivery({ latestBlockId: first }))).status).toBe(200);
    expect(await resend(first)).toMatchObject({ status: 409, body: { error: "stale_block" } });
    expect((await resend(UNKNOWN_ID)).status).toBe(404);

    const { id: latest } = await latestBlock();
    await prisma.planBlock.update({ where: { id: latest }, data: { weeks: null, endsOn: null } });
    expect(await resend(latest)).toMatchObject({
      status: 409,
      body: { error: "missing_duration" },
    });
  });
});
