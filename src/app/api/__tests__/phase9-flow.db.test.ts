import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { syncProgramCatalog } from "@/services/program.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { addOneBusinessMonth } from "@/utils/service-period";

/**
 * Fase 9 a través de las rutas (DECISIONS B20, A43, SDD §7.9, §9.7): inicio de sesión del panel
 * con código + PIN, cookie de sesión, rutas protegidas, registrar una entrega y cerrar sesión. Y que
 * ninguna respuesta sin sesión exponga datos de clientes.
 */

const codes: string[] = [];
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendPanelLoginCodeEmail: async (input: { code: string }) => {
    codes.push(input.code);
    return { mode: "console" };
  },
}));

// Las páginas leen la cookie con `cookies()` y redirigen con `redirect()`.
let pageCookie: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "hm_panel" && pageCookie !== undefined ? { name, value: pageCookie } : undefined,
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const requestCodeRoute = await import("../panel/login/request/route");
const confirmRoute = await import("../panel/login/confirm/route");
const logoutRoute = await import("../panel/logout/route");
const logoutAllRoute = await import("../panel/logout-all/route");
const deliveriesRoute = await import("../panel/deliveries/route");
const correctRoute = await import("../panel/deliveries/correct/route");
const removeRoute = await import("../panel/deliveries/remove/route");
const { requirePanelPageSession } = await import("@/app/panel/_lib/session");

const FERRO = "ferro@example.com";
const PIN = "482917";
const COOKIE = "hm_panel";
let ipCounter = 0;

function post(
  path: string,
  init: { body?: unknown; cookie?: string; contentType?: string; ip?: string } = {},
) {
  const headers = new Headers({ "content-type": init.contentType ?? "application/json" });
  headers.set("x-forwarded-for", init.ip ?? `10.9.0.${++ipCounter % 250}`);
  if (init.cookie !== undefined) headers.set("cookie", `${COOKIE}=${init.cookie}`);
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

async function json(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** Valor de la cookie del panel en `Set-Cookie`, o `undefined`. */
function sessionCookieFrom(response: Response): { value: string; header: string } | undefined {
  const header = response.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${COOKIE}=([^;]*)`));
  return match ? { value: match[1]!, header } : undefined;
}

describe.skipIf(!testDatabaseUrl)("API de la Fase 9 (panel de Ferro) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let customerId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.PANEL_LOGIN_EMAIL = FERRO;
    process.env.FERRO_APPROVAL_PIN_HASH = await hashApprovalPin(PIN, 4);
    resetConfigCache();
  });
  beforeEach(async () => {
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    codes.length = 0;
    pageCookie = undefined;
    // Una clienta con su mes vigente y sin plan registrado.
    const program = await prisma.program.findUniqueOrThrow({ where: { slug: "hm-run" } });
    const customer = await prisma.customer.create({
      data: {
        fullName: "Ana Secreta",
        email: "ana.secreta@example.com",
        whatsapp: "+525512345678",
      },
    });
    const paidAt = new Date(Date.now() - 2 * 24 * 3600_000);
    const contract = await prisma.contract.create({
      data: {
        reference: "HM-2026-000901",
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
  });
  afterAll(async () => {
    delete process.env.PANEL_LOGIN_EMAIL;
    delete process.env.FERRO_APPROVAL_PIN_HASH;
    resetConfigCache();
    await prisma.$disconnect();
  });

  async function signIn(): Promise<string> {
    // Un código por correo cada 60 s: para abrir otra sesión en la misma prueba, sin esperar.
    await prisma.rateLimitBucket.deleteMany();
    await requestCodeRoute.POST(post("/api/panel/login/request", { body: { email: FERRO } }));
    const res = await confirmRoute.POST(
      post("/api/panel/login/confirm", { body: { email: FERRO, code: codes.at(-1), pin: PIN } }),
    );
    expect(res.status).toBe(200);
    return sessionCookieFrom(res)!.value;
  }

  const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
  const delivery = (overrides: Record<string, unknown> = {}) => ({
    customerId,
    latestBlockId: null,
    deliveredOn: today(),
    weeks: 4,
    ...overrides,
  });
  const today = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());

  it("pedir el código responde igual para el correo autorizado y para cualquier otro", async () => {
    const ferro = await json(
      await requestCodeRoute.POST(post("/api/panel/login/request", { body: { email: FERRO } })),
    );
    const other = await json(
      await requestCodeRoute.POST(
        post("/api/panel/login/request", { body: { email: "ana.secreta@example.com" } }),
      ),
    );
    expect(ferro).toEqual(other);
    expect(ferro.status).toBe(200);
    expect(codes).toHaveLength(1);
  });

  it("entrar con código y PIN pone una cookie httpOnly de 14 días; los fallos responden igual", async () => {
    await requestCodeRoute.POST(post("/api/panel/login/request", { body: { email: FERRO } }));
    const code = codes[0]!;
    const wrongCode = await json(
      await confirmRoute.POST(
        post("/api/panel/login/confirm", {
          body: { email: FERRO, code: code === "000000" ? "111111" : "000000", pin: PIN },
        }),
      ),
    );
    const wrongPin = await json(
      await confirmRoute.POST(
        post("/api/panel/login/confirm", { body: { email: FERRO, code, pin: "999999" } }),
      ),
    );
    const otherEmail = await json(
      await confirmRoute.POST(
        post("/api/panel/login/confirm", { body: { email: "otro@example.com", code, pin: PIN } }),
      ),
    );
    expect(wrongCode).toEqual(wrongPin);
    expect(wrongCode).toEqual(otherEmail);
    expect(wrongCode).toMatchObject({ status: 400, body: { error: "invalid_login" } });

    const ok = await confirmRoute.POST(
      post("/api/panel/login/confirm", { body: { email: FERRO, code, pin: PIN } }),
    );
    expect(ok.status).toBe(200);
    const cookie = sessionCookieFrom(ok)!;
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cookie.header).toMatch(/HttpOnly/i);
    expect(cookie.header).toMatch(/SameSite=lax/i);
    expect(cookie.header).toMatch(/Path=\//);
    expect(cookie.header).toMatch(/Max-Age=1209600/);
    expect(ok.headers.get("cache-control")).toBe("no-store");
  });

  it("cada ruta del panel sin sesión, con una cookie alterada o vencida responde 401 sin datos", async () => {
    const token = await signIn();
    const altered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
    for (const cookie of [undefined, "", altered, "no-es-un-token"]) {
      for (const [route, path, body] of [
        [logoutAllRoute, "/api/panel/logout-all", {}],
        [deliveriesRoute, "/api/panel/deliveries", delivery()],
        [
          correctRoute,
          "/api/panel/deliveries/correct",
          { blockId: UNKNOWN_ID, deliveredOn: today(), weeks: 4 },
        ],
        [removeRoute, "/api/panel/deliveries/remove", { blockId: UNKNOWN_ID }],
      ] as const) {
        const res = await route.POST(post(path, { body, cookie }));
        const raw = await res.text();
        expect(res.status).toBe(401);
        expect(JSON.parse(raw)).toMatchObject({ error: "session_required" });
        expect(raw).not.toContain("ana.secreta");
        expect(raw).not.toContain("Ana Secreta");
      }
    }
    // Vencida: la sesión de 14 días ya no sirve al día 15.
    await prisma.authSession.updateMany({
      data: {
        createdAt: new Date(Date.now() - 15 * 24 * 3600_000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const expired = await deliveriesRoute.POST(
      post("/api/panel/deliveries", {
        body: delivery(),
        cookie: token,
      }),
    );
    expect(expired.status).toBe(401);
    expect(sessionCookieFrom(expired)?.header).toMatch(/Max-Age=0/);
    expect(await prisma.planBlock.count()).toBe(0);
  });

  it("con sesión registra, corrige y quita una entrega; valida el body y exige JSON (Fase 10)", async () => {
    const token = await signIn();
    const send = (route: { POST: typeof deliveriesRoute.POST }, path: string, body: unknown) =>
      route
        .POST(post(`/api/panel/deliveries${path}`, { body, cookie: token }))
        .then((response) => json(response));

    for (const bad of [{ customerId: "x" }, delivery({ weeks: 0 }), delivery({ weeks: 13 })]) {
      expect((await send(deliveriesRoute, "", bad)).status).toBe(400);
    }
    const notJson = await deliveriesRoute.POST(
      post("/api/panel/deliveries", { body: {}, cookie: token, contentType: "text/plain" }),
    );
    expect(notJson.status).toBe(415);
    expect(await send(deliveriesRoute, "", delivery({ deliveredOn: "2099-01-01" }))).toMatchObject({
      status: 422,
      body: { error: "invalid_date" },
    });
    expect((await send(deliveriesRoute, "", delivery({ customerId: UNKNOWN_ID }))).status).toBe(
      404,
    );

    const ok = await send(deliveriesRoute, "", delivery());
    expect(ok).toMatchObject({
      status: 200,
      body: { success: true, deliveredOn: today(), weeks: 4, startsOn: today() },
    });
    // Un doble clic: el bloque más reciente ya no es el que veía la página.
    expect(await send(deliveriesRoute, "", delivery())).toMatchObject({
      status: 409,
      body: { error: "stale_block" },
    });

    const { id: blockId } = await prisma.planBlock.findFirstOrThrow();
    expect(
      await send(correctRoute, "/correct", { blockId, deliveredOn: today(), weeks: 6 }),
    ).toMatchObject({ status: 200, body: { weeks: 6 } });
    expect(await send(removeRoute, "/remove", { blockId })).toEqual({
      status: 200,
      body: { success: true },
    });
    expect((await send(removeRoute, "/remove", { blockId })).status).toBe(409);
    expect((await send(removeRoute, "/remove", { blockId: UNKNOWN_ID })).status).toBe(404);
  });

  it("cerrar sesión borra la cookie e invalida el token; cerrar todas deja fuera a todos", async () => {
    const a = await signIn();
    const b = await signIn();
    const logout = await logoutRoute.POST(post("/api/panel/logout", { cookie: a, body: {} }));
    expect(logout.status).toBe(200);
    expect(sessionCookieFrom(logout)?.header).toMatch(/Max-Age=0/);
    const afterLogout = await logoutAllRoute.POST(
      post("/api/panel/logout-all", { cookie: a, body: {} }),
    );
    expect(afterLogout.status).toBe(401);

    const all = await json(
      await logoutAllRoute.POST(post("/api/panel/logout-all", { cookie: b, body: {} })),
    );
    expect(all).toMatchObject({ status: 200, body: { closed: 1 } });
    const afterAll = await logoutAllRoute.POST(
      post("/api/panel/logout-all", { cookie: b, body: {} }),
    );
    expect(afterAll.status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: "admin.logout" } })).toBe(2);
  });

  it("las páginas del panel sin una sesión válida redirigen a Entrar", async () => {
    await expect(requirePanelPageSession()).rejects.toThrow("REDIRECT:/panel/entrar");
    pageCookie = "token-inventado";
    await expect(requirePanelPageSession()).rejects.toThrow("REDIRECT:/panel/entrar");
    pageCookie = await signIn();
    await expect(requirePanelPageSession()).resolves.toMatchObject({ subject: "panel:ferro" });
  });
});
