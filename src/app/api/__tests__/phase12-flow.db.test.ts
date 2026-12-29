import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resetConfigCache } from "@/lib/config";
import { hashToken } from "@/lib/crypto";
import { recordDeliveryFromPanel, removeDelivery } from "@/services/delivery.service";
import { getInitialTestsView } from "@/services/initial-tests.service";
import { getPanelCustomer } from "@/services/panel-customers.service";
import { syncProgramCatalog } from "@/services/program.service";
import { createSession } from "@/services/session.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { addDays, businessDate } from "@/utils/business-calendar";
import { addOneBusinessMonth } from "@/utils/service-period";

/**
 * Fase 12 a través de las rutas (RF-27, DECISIONS A47, SDD §7.10): pedir las pruebas, guardar avance,
 * enviarlas, corregirlas hasta que llega el plan, el correo a Ferro y los límites.
 */

const sendInitialTestsEmail = vi.fn();
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendInitialTestsEmail: (...args: unknown[]) => sendInitialTestsEmail(...args),
}));

const linkRoute = await import("../panel/initial-tests/link/route");
const cancelRoute = await import("../panel/initial-tests/cancel/route");
const saveRoute = await import("../initial-tests/save/route");
const submitRoute = await import("../initial-tests/submit/route");

const DAY = 24 * 3600_000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const today = () => businessDate(new Date());
type Route = { POST: (request: NextRequest) => Promise<Response> };

describe.skipIf(!testDatabaseUrl)("API de la Fase 12 (pruebas iniciales) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let customerId: string;
  let cookie: string;
  let sequence = 0;

  beforeAll(() => {
    process.env.DATABASE_URL = testDatabaseUrl;
    resetConfigCache();
  });
  beforeEach(async () => {
    sendInitialTestsEmail.mockReset().mockResolvedValue({ mode: "console" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    const customer = await prisma.customer.create({
      data: { fullName: "Ana Secreta", email: "ana@example.com", whatsapp: "+525512345678" },
    });
    customerId = customer.id;
    await payMonth("hm-run", 2);
    cookie = (await createSession({ subject: "panel:ferro", ttlMs: 3600_000 }, {}, prisma)).token;
  });
  afterAll(async () => {
    resetConfigCache();
    await prisma.$disconnect();
  });

  async function payMonth(slug: string, daysAgo: number) {
    sequence += 1;
    const program = await prisma.program.findUniqueOrThrow({ where: { slug } });
    const paidAt = new Date(Date.now() - daysAgo * DAY);
    const money = { amount: program.monthlyPrice, currency: "MXN" };
    const contract = await prisma.contract.create({
      data: {
        reference: `HM-2026-${String(120_000 + sequence)}`,
        customerId,
        programId: program.id,
        paymentType: "one_time",
        status: "active",
        serviceStartDate: paidAt,
        serviceEndDate: addOneBusinessMonth(paidAt),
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
  }

  async function post(route: Route, body: unknown, headers: Record<string, string> = {}) {
    const response = await route.POST(
      new NextRequest("http://localhost:3000/api/x", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }
  const requestLink = (id = customerId) =>
    post(linkRoute, { customerId: id }, { cookie: `hm_panel=${cookie}` });
  async function newToken(): Promise<string> {
    const { status, body } = await requestLink();
    expect(status).toBe(200);
    return (body.url as string).split("/pruebas/")[1]!;
  }
  const results = () => ({ run5kTime: "25:30", run5kDate: addDays(today(), -3) });
  const send = (route: Route, token: string, overrides: Record<string, unknown> = {}) =>
    post(route, { token, results: results(), comment: "", ...overrides });
  const tests = async () => (await getPanelCustomer(customerId, prisma))!.tests;
  async function deliverPlan() {
    const latest = (await getPanelCustomer(customerId, prisma))!.blocks[0]?.id ?? null;
    await recordDeliveryFromPanel(
      { customerId, latestBlockId: latest, deliveredOn: today(), weeks: 4 },
      {},
      prisma,
    );
    return (await getPanelCustomer(customerId, prisma))!.blocks[0]!.id;
  }

  it("pedir las pruebas exige la sesión y un mes vigente; solo se guarda el hash", async () => {
    expect(await post(linkRoute, { customerId })).toMatchObject({
      status: 401,
      body: { error: "session_required" },
    });
    expect(await requestLink(UNKNOWN_ID)).toMatchObject({ status: 404 });
    expect(await prisma.initialTest.count()).toBe(0);

    const token = await newToken();
    const [link] = await prisma.initialTestLink.findMany();
    expect(link!.tokenHash).toBe(hashToken(token));
    expect(link!.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * DAY);
    const audit = await prisma.auditLog.findMany();
    expect(audit.map((entry) => entry.action)).toEqual(["tests.link_created"]);
    expect(JSON.stringify([link, audit])).not.toContain(token);
    expect(await tests()).toMatchObject({
      open: true,
      results: [],
      pending: { programName: "HM RUN", hasProgress: false },
    });

    await prisma.servicePeriod.updateMany({ data: { endDate: new Date() } });
    expect(await requestLink()).toMatchObject({
      status: 409,
      body: { error: "no_current_month" },
    });
  });

  it("guarda avance incompleto sin avisar a Ferro, y otro enlace abre el mismo avance", async () => {
    const token = await newToken();
    expect(
      await send(saveRoute, token, { results: { run5kTime: "25:30", run5kDate: "" } }),
    ).toMatchObject({ status: 200, body: { form: { submittedAt: null } } });
    expect(sendInitialTestsEmail).not.toHaveBeenCalled();
    expect(await tests()).toMatchObject({ results: [], pending: { hasProgress: true } });

    const second = await newToken();
    expect(await prisma.initialTest.count()).toBe(1);
    for (const each of [token, second]) {
      expect(await getInitialTestsView(each, prisma)).toMatchObject({
        state: "found",
        form: { editable: true, firstName: "Ana", input: { run5kTime: "25:30" } },
      });
    }
    // La página del cliente no recibe su correo ni su WhatsApp.
    const view = JSON.stringify(await getInitialTestsView(token, prisma));
    expect(view).not.toMatch(/ana@example|5512345678|Secreta/);
  });

  it("enviar exige todos los campos, con el error de cada uno, y no guarda nada", async () => {
    const token = await newToken();
    expect(await send(submitRoute, token, { results: { run5kTime: "25" } })).toMatchObject({
      status: 400,
      body: {
        error: "invalid_input",
        fields: {
          "results.run5kTime": expect.stringContaining("25:30") as string,
          "results.run5kDate": "Este dato es obligatorio.",
        },
      },
    });
    const old = { ...results(), run5kDate: addDays(today(), -15) };
    expect(await send(submitRoute, token, { results: old })).toMatchObject({ status: 400 });
    expect(await send(submitRoute, token, { comment: "x".repeat(501) })).toMatchObject({
      status: 400,
      body: { fields: { comment: expect.stringContaining("500") as string } },
    });
    expect(await send(submitRoute, token, { results: { otro: "1" } })).toMatchObject({
      status: 400,
    });
    expect((await prisma.initialTest.findFirstOrThrow()).status).toBe("draft");
    expect(sendInitialTestsEmail).not.toHaveBeenCalled();
  });

  it("al enviar, Ferro recibe la tabla y la ficha muestra los resultados", async () => {
    const token = await newToken();
    expect(await send(submitRoute, token, { comment: " Con\r\nviento " })).toMatchObject({
      status: 200,
      body: { form: { editable: true, comment: "Con\nviento" } },
    });
    expect(sendInitialTestsEmail).toHaveBeenCalledTimes(1);
    expect(sendInitialTestsEmail.mock.calls[0]![0]).toMatchObject({
      correction: false,
      customerName: "Ana Secreta",
      programName: "HM RUN",
      comment: "Con\nviento",
      customerUrl: `http://localhost:3000/panel/clientes/${customerId}`,
      whatsappUrl: "https://wa.me/525512345678",
      results: [
        { label: "Tiempo en 5 km", value: "25:30 min", previous: null },
        { label: "Ritmo medio en 5 km", value: "5:06 min/km", previous: null },
        { label: "Fecha de la marca de 5 km", previous: null },
      ],
    });
    expect(await tests()).toMatchObject({
      pending: null,
      results: [{ programName: "HM RUN", comment: "Con\nviento", correctedAt: null }],
    });
    // Un avance que llega tarde (otra pestaña) no pisa lo enviado.
    expect(await send(saveRoute, token, { results: {} })).toMatchObject({
      status: 409,
      body: { error: "already_submitted" },
    });
  });

  it("una corrección avisa qué cambió; sin cambios no manda otro correo", async () => {
    const token = await newToken();
    await send(submitRoute, token);
    expect((await send(submitRoute, token)).status).toBe(200);
    expect(sendInitialTestsEmail).toHaveBeenCalledTimes(1);

    const corrected = { ...results(), run5kTime: "24:50" };
    expect(await send(submitRoute, token, { results: corrected })).toMatchObject({ status: 200 });
    expect(sendInitialTestsEmail).toHaveBeenCalledTimes(2);
    expect(sendInitialTestsEmail.mock.lastCall![0]).toMatchObject({
      correction: true,
      results: [
        { value: "24:50 min", previous: "25:30 min" },
        { value: "4:58 min/km", previous: "5:06 min/km" },
        { previous: null },
      ],
    });
    const audit = await prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(audit.map((entry) => entry.action)).toEqual([
      "tests.link_created",
      "tests.submitted",
      "tests.corrected",
    ]);
    // La bitácora dice qué campo cambió, nunca el valor.
    expect(audit[2]!.metadata).toMatchObject({ changedFields: ["run5kTime"] });
    expect(JSON.stringify(audit.map((entry) => entry.metadata))).not.toMatch(/1490|1530/);
  });

  it("se corrige solo hasta recibir el plan; si Ferro quita la entrega, se vuelve a poder", async () => {
    // Un plan anterior a la solicitud no cierra las pruebas.
    await deliverPlan();
    const token = await newToken();
    expect((await send(submitRoute, token)).status).toBe(200);

    const blockId = await deliverPlan();
    const corrected = { results: { ...results(), run5kTime: "24:50" } };
    expect(await send(submitRoute, token, corrected)).toMatchObject({
      status: 409,
      body: { error: "plan_delivered" },
    });
    expect(await getInitialTestsView(token, prisma)).toMatchObject({
      form: { editable: false, input: { run5kTime: "25:30" } },
    });
    await removeDelivery({ blockId }, {}, prisma);
    expect((await send(submitRoute, token, corrected)).status).toBe(200);

    // Después del plan, pedirlas otra vez crea unas nuevas y las anteriores quedan en el historial.
    await deliverPlan();
    const next = await newToken();
    expect(await prisma.initialTest.count()).toBe(2);
    expect(await getInitialTestsView(next, prisma)).toMatchObject({ form: { input: {} } });
    expect(await tests()).toMatchObject({ pending: { programName: "HM RUN" } });
    await send(submitRoute, next);
    expect((await tests()).results).toHaveLength(2);
  });

  it("se piden las pruebas del programa del mes vigente", async () => {
    await newToken();
    await prisma.servicePeriod.updateMany({ data: { endDate: new Date(Date.now() - 1000) } });
    await payMonth("hm-complete", 0);
    const token = await newToken();
    expect(await getInitialTestsView(token, prisma)).toMatchObject({
      form: { program: "hm-complete" },
    });
    expect(await send(submitRoute, token)).toMatchObject({
      status: 400,
      body: { fields: { "results.squat5Load": "Este dato es obligatorio." } },
    });
  });

  it("si el correo falla, los resultados quedan guardados y el fallo en la bitácora", async () => {
    sendInitialTestsEmail.mockRejectedValue(new Error("sin servicio"));
    const token = await newToken();
    expect((await send(submitRoute, token)).status).toBe(200);
    expect((await tests()).results).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: "tests.notification_failed" } })).toBe(1);
  });

  it("un enlace inventado o vencido responde lo mismo", async () => {
    const token = await newToken();
    await prisma.initialTestLink.updateMany({ data: { expiresAt: new Date() } });
    const responses = await Promise.all(
      [token, "x".repeat(43), "corto"].map((each) => send(submitRoute, each)),
    );
    for (const response of responses) {
      expect(response).toEqual(responses[0]);
      expect(response).toMatchObject({ status: 404, body: { error: "link_unavailable" } });
    }
    expect(await getInitialTestsView(token, prisma)).toEqual({ state: "expired" });
  });

  it("cancelar desactiva todos los enlaces y conserva el avance para el siguiente", async () => {
    const tokens = [await newToken(), await newToken()];
    await send(saveRoute, tokens[0]!, { results: { run5kTime: "25:30" } });
    expect(await post(cancelRoute, { customerId })).toMatchObject({ status: 401 });
    expect((await tests()).open).toBe(true);

    const cancel = () => post(cancelRoute, { customerId }, { cookie: `hm_panel=${cookie}` });
    expect(await cancel()).toMatchObject({ status: 200 });
    for (const token of tokens) {
      expect(await getInitialTestsView(token, prisma)).toEqual({ state: "expired" });
      expect((await send(submitRoute, token)).status).toBe(404);
    }
    expect(await tests()).toMatchObject({ open: false, pending: null, results: [] });
    // Repetirlo no hace nada más.
    expect(await cancel()).toMatchObject({ status: 200 });
    expect(await prisma.auditLog.count({ where: { action: "tests.links_cancelled" } })).toBe(1);

    expect(await getInitialTestsView(await newToken(), prisma)).toMatchObject({
      form: { input: { run5kTime: "25:30" } },
    });
  });

  it("limita los envíos por enlace y las solicitudes por IP", async () => {
    const token = await newToken();
    for (let i = 0; i < 10; i += 1) expect((await send(submitRoute, token)).status).toBe(200);
    expect(await send(submitRoute, token)).toMatchObject({
      status: 429,
      body: { error: "rate_limited" },
    });
    await prisma.rateLimitBucket.updateMany({
      where: { key: { startsWith: "initial-tests:ip" } },
      data: { count: 60 },
    });
    expect((await send(saveRoute, token)).status).toBe(429);
  });

  it("dos envíos a la vez dejan un solo correo y un solo envío", async () => {
    const token = await newToken();
    const both = await Promise.all([send(submitRoute, token), send(submitRoute, token)]);
    expect(both.map((response) => response.status)).toEqual([200, 200]);
    expect(sendInitialTestsEmail).toHaveBeenCalledTimes(1);
  });
});
