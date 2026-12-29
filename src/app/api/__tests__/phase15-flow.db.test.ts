import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { EmailDeliveryError } from "@/services/email.service";
import { confirmCustomerEmailChange } from "@/services/panel-customer-edit.service";
import { syncProgramCatalog } from "@/services/program.service";
import { createSession } from "@/services/session.service";
import { confirmVerificationCode } from "@/services/verification.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

/**
 * Fase 15, parte 1 (RF-15, RF-16, RF-25, DECISIONS B25, A50): editar nombre y WhatsApp con la sesión, y el
 * correo con el PIN y un código enviado al correo nuevo.
 */

const mail = vi.fn();
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendEmailChangeCodeEmail: (input: unknown) => mail(input),
}));
const stripeUpdate = vi.fn();
vi.mock("@/lib/stripe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stripe")>()),
  getStripe: () => ({ customers: { update: stripeUpdate } }),
}));

const routes = {
  update: await import("../panel/customers/update/route"),
  request: await import("../panel/customers/email/request/route"),
  confirm: await import("../panel/customers/email/confirm/route"),
};

const PIN = "482917";
const WRONG_PIN = "111222";
const NEW_EMAIL = "ana@nuevo.mx";

describe.skipIf(!testDatabaseUrl)("Fase 15 (editar clientes) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let cookie: string;
  let customerId: string;
  let ip = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.FERRO_APPROVAL_PIN_HASH = await hashApprovalPin(PIN, 4);
    resetConfigCache();
  });
  beforeEach(async () => {
    mail.mockReset().mockResolvedValue({ mode: "console" });
    stripeUpdate.mockReset().mockResolvedValue({});
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    cookie = (await createSession({ subject: "panel:ferro", ttlMs: 3600_000 }, {}, prisma)).token;
    customerId = await createCustomer("ana", "cus_ana");
  });
  afterAll(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.FERRO_APPROVAL_PIN_HASH;
    resetConfigCache();
    await prisma.$disconnect();
  });

  async function createCustomer(name: string, stripeCustomerId: string | null = null) {
    const { id } = await prisma.customer.create({
      data: {
        fullName: `${name} Secreta`,
        email: `${name}@example.com`,
        whatsapp: "+525512345678",
        stripeCustomerId,
      },
    });
    return id;
  }

  async function post(
    route: keyof typeof routes,
    body: object,
    options: { cookie?: string | null; contentType?: string } = {},
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const headers = new Headers({
      "content-type": options.contentType ?? "application/json",
      "x-forwarded-for": `10.15.0.${++ip % 250}`,
    });
    if (options.cookie !== null) headers.set("cookie", `hm_panel=${options.cookie ?? cookie}`);
    const response = await routes[route].POST(
      new NextRequest(`http://localhost:3000/api/panel/customers/${route}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: await response.json() };
  }

  const customer = (id = customerId) => prisma.customer.findUniqueOrThrow({ where: { id } });
  const contact = (extra: object = {}) => ({
    customerId,
    fullName: "Ana López",
    whatsapp: { country: "US", number: "415 555 2671" },
    ...extra,
  });
  /** Pide el código para el correo nuevo y devuelve el que se mandó. */
  async function requestCode(email = NEW_EMAIL, id = customerId): Promise<string> {
    expect((await post("request", { customerId: id, email })).status).toBe(200);
    return (mail.mock.lastCall![0] as { code: string }).code;
  }
  const confirmation = (code: string, extra: object = {}) => ({
    customerId,
    email: NEW_EMAIL,
    code,
    pin: PIN,
    ...extra,
  });
  const wrong = (code: string) => (code === "000000" ? "000001" : "000000");

  it("sin una sesión válida las tres rutas responden 401 sin datos ni cambios", async () => {
    const code = await requestCode();
    mail.mockClear();
    for (const bad of [null, "token-inventado"]) {
      for (const [route, body] of [
        ["update", contact()],
        ["request", { customerId, email: "otro@nuevo.mx" }],
        ["confirm", confirmation(code)],
      ] as const) {
        const result = await post(route, body, { cookie: bad });
        expect(result).toMatchObject({ status: 401, body: { error: "session_required" } });
        expect(JSON.stringify(result.body)).not.toContain("Secreta");
      }
    }
    expect(mail).not.toHaveBeenCalled();
    expect(await customer()).toMatchObject({
      fullName: "ana Secreta",
      email: "ana@example.com",
      whatsapp: "+525512345678",
    });
  });

  it("todas exigen JSON y un cliente que exista", async () => {
    const id = crypto.randomUUID();
    for (const [route, body] of [
      ["update", contact({ customerId: id })],
      ["request", { customerId: id, email: NEW_EMAIL }],
      ["confirm", confirmation("123456", { customerId: id })],
    ] as const) {
      expect((await post(route, body, { contentType: "text/plain" })).status).toBe(415);
      expect(await post(route, body)).toMatchObject({ status: 404, body: { error: "not_found" } });
    }
  });

  describe("POST /api/panel/customers/update", () => {
    it("guarda nombre y WhatsApp en E.164, y audita solo qué campos cambiaron", async () => {
      expect(await post("update", contact({ fullName: "  Ana López " }))).toMatchObject({
        status: 200,
        body: { changed: ["fullName", "whatsapp"] },
      });
      expect(await customer()).toMatchObject({ fullName: "Ana López", whatsapp: "+14155552671" });
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: "customer.updated" },
      });
      expect(audit).toMatchObject({
        actor: "ferro",
        entityId: customerId,
        metadata: { source: "panel", fields: ["fullName", "whatsapp"], stripeUpdated: true },
      });
      expect(JSON.stringify(audit)).not.toMatch(/López|Secreta|4155552671/);
    });

    it("sin cambios no escribe en la bitácora", async () => {
      const same = { fullName: "ana Secreta", whatsapp: { country: "MX", number: "5512345678" } };
      expect(await post("update", contact(same))).toMatchObject({
        status: 200,
        body: { changed: [] },
      });
      expect(await prisma.auditLog.count()).toBe(0);
      expect(stripeUpdate).not.toHaveBeenCalled();
    });

    it("también cambia el nombre y el teléfono en Stripe, si el cliente está ahí", async () => {
      await post("update", contact());
      expect(stripeUpdate).toHaveBeenCalledTimes(1);
      expect(stripeUpdate.mock.calls[0]!.slice(0, 2)).toEqual([
        "cus_ana",
        { name: "Ana López", phone: "+14155552671" },
      ]);
      const other = await createCustomer("beto");
      expect((await post("update", contact({ customerId: other }))).status).toBe(200);
      expect(await customer(other)).toMatchObject({ fullName: "Ana López" });
      expect(stripeUpdate).toHaveBeenCalledTimes(1);
    });

    it("si Stripe falla no guarda nada, y se puede reintentar", async () => {
      stripeUpdate.mockRejectedValueOnce(new Error("falló con Ana López"));
      expect(await post("update", contact())).toMatchObject({
        status: 502,
        body: { error: "stripe_failed", message: expect.stringContaining("no se guardó nada") },
      });
      expect(await customer()).toMatchObject({
        fullName: "ana Secreta",
        whatsapp: "+525512345678",
      });
      expect(await prisma.auditLog.count()).toBe(0);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("López");
      expect((await post("update", contact())).status).toBe(200);
      expect((await customer()).fullName).toBe("Ana López");
    });

    it("valida como el formulario e ignora cualquier otro campo", async () => {
      for (const bad of [
        { fullName: "A" },
        { fullName: "x".repeat(121) },
        { whatsapp: { country: "MX", number: "123" } },
        { whatsapp: { country: "XX", number: "5512345678" } },
      ]) {
        expect((await post("update", contact(bad))).status).toBe(400);
      }
      await post("update", contact({ email: "otro@example.com", stripeCustomerId: "cus_x" }));
      expect(await customer()).toMatchObject({
        email: "ana@example.com",
        stripeCustomerId: "cus_ana",
      });
    });
  });

  describe("cambio de correo", () => {
    it("con el código y el PIN lo cambia en la BD y en Stripe, y lo audita sin los correos", async () => {
      const code = await requestCode("  Ana@Nuevo.MX ");
      expect(mail).toHaveBeenCalledWith({ to: NEW_EMAIL, code, expiresInMinutes: 10 });
      expect((await customer()).email).toBe("ana@example.com");

      expect(await post("confirm", confirmation(code))).toMatchObject({
        status: 200,
        body: { email: NEW_EMAIL },
      });
      expect((await customer()).email).toBe(NEW_EMAIL);
      expect(stripeUpdate).toHaveBeenCalledTimes(1);
      expect(stripeUpdate.mock.calls[0]!.slice(0, 2)).toEqual(["cus_ana", { email: NEW_EMAIL }]);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: "customer.email_changed" },
      });
      expect(audit).toMatchObject({
        actor: "ferro",
        metadata: { source: "panel", stripeUpdated: true },
      });
      expect(JSON.stringify(audit)).not.toContain("@");

      // Un solo uso.
      expect(await post("confirm", confirmation(code))).toMatchObject({
        status: 400,
        body: { error: "code_expired" },
      });
    });

    it("sin cliente de Stripe solo cambia la BD", async () => {
      const id = await createCustomer("beto");
      const code = await requestCode(NEW_EMAIL, id);
      expect((await post("confirm", confirmation(code, { customerId: id }))).status).toBe(200);
      expect((await customer(id)).email).toBe(NEW_EMAIL);
      expect(stripeUpdate).not.toHaveBeenCalled();
    });

    it("no manda código a un correo inválido, igual al actual o de otro cliente", async () => {
      await createCustomer("beto");
      const cases = [
        ["no-es-correo", 400, "invalid_input"],
        ["ANA@example.com", 422, "invalid_email"],
        ["Beto@example.com", 409, "email_in_use"],
      ] as const;
      for (const [email, status, error] of cases) {
        expect(await post("request", { customerId, email })).toMatchObject({
          status,
          body: { error },
        });
      }
      expect(mail).not.toHaveBeenCalled();
    });

    it("limita los códigos por correo y avisa si el correo no salió", async () => {
      await requestCode();
      expect(await post("request", { customerId, email: NEW_EMAIL })).toMatchObject({
        status: 429,
        body: { error: "rate_limited" },
      });
      expect(mail).toHaveBeenCalledTimes(1);
      mail.mockRejectedValue(new EmailDeliveryError("sin servicio"));
      expect(await post("request", { customerId, email: "otro@nuevo.mx" })).toMatchObject({
        status: 502,
        body: { error: "email_failed" },
      });
    });

    it("un PIN incorrecto no gasta el código; 5 bloquean los cambios de correo 15 minutos", async () => {
      const code = await requestCode();
      for (const remaining of [4, 3, 2, 1]) {
        expect(await post("confirm", confirmation(code, { pin: WRONG_PIN }))).toMatchObject({
          status: 403,
          body: { error: "invalid_pin", remainingAttempts: remaining },
        });
      }
      expect((await prisma.oTPVerification.findFirstOrThrow()).attempts).toBe(0);
      expect(await post("confirm", confirmation(code, { pin: WRONG_PIN }))).toMatchObject({
        status: 429,
        body: { error: "pin_locked", retryAfterSeconds: 900 },
      });
      expect((await post("confirm", confirmation(code))).status).toBe(429);
      expect((await customer()).email).toBe("ana@example.com");
      const audit = await prisma.auditLog.findMany({
        where: { action: "customer.email_change_pin_failed" },
      });
      expect(audit).toHaveLength(5);
      expect(JSON.stringify(audit)).not.toMatch(new RegExp(`${WRONG_PIN}|@`));
      // El resto del panel sigue igual.
      expect((await post("update", contact())).status).toBe(200);
    });

    it("cada código incorrecto cuenta, y con 5 deja de servir", async () => {
      const code = await requestCode();
      for (const remaining of [4, 3, 2, 1]) {
        expect(await post("confirm", confirmation(wrong(code)))).toMatchObject({
          status: 400,
          body: { error: "invalid_code", remainingAttempts: remaining },
        });
      }
      for (const last of [wrong(code), code]) {
        expect(await post("confirm", confirmation(last))).toMatchObject({
          status: 400,
          body: { error: "too_many_attempts" },
        });
      }
      expect((await customer()).email).toBe("ana@example.com");
    });

    it("el código vence, y solo vale para ese cliente, ese correo y este propósito", async () => {
      const other = await createCustomer("beto");
      const code = await requestCode();
      for (const extra of [{ customerId: other }, { email: "otro@nuevo.mx" }]) {
        expect(await post("confirm", confirmation(code, extra))).toMatchObject({
          status: 400,
          body: { error: "code_expired" },
        });
      }
      // No sirve para verificar el correo en la contratación.
      expect(await confirmVerificationCode(NEW_EMAIL, code, prisma)).toEqual({ status: "expired" });
      const later = new Date(Date.now() + 11 * 60_000);
      expect(await confirmCustomerEmailChange(confirmation(code), {}, prisma, later)).toEqual({
        status: "expired",
      });
      expect((await customer()).email).toBe("ana@example.com");
      expect((await customer(other)).email).toBe("beto@example.com");
    });

    it("si Stripe falla no cambia nada y el mismo código sirve para reintentar", async () => {
      const code = await requestCode();
      stripeUpdate.mockRejectedValueOnce(new Error(`falló con ${NEW_EMAIL}`));
      expect(await post("confirm", confirmation(code))).toMatchObject({
        status: 502,
        body: { error: "stripe_failed" },
      });
      expect((await customer()).email).toBe("ana@example.com");
      expect(await prisma.auditLog.count({ where: { action: "customer.email_changed" } })).toBe(0);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(NEW_EMAIL);

      expect((await post("confirm", confirmation(code))).status).toBe(200);
      expect((await customer()).email).toBe(NEW_EMAIL);
    });

    it("si alguien se inscribe con ese correo antes de confirmar, no cambia nada", async () => {
      const code = await requestCode();
      await prisma.customer.create({
        data: { fullName: "Otra Persona", email: NEW_EMAIL, whatsapp: "+525512345678" },
      });
      expect(await post("confirm", confirmation(code))).toMatchObject({
        status: 409,
        body: { error: "email_in_use" },
      });
      expect((await customer()).email).toBe("ana@example.com");
      expect(stripeUpdate).not.toHaveBeenCalled();
    });

    it("dos confirmaciones a la vez cambian el correo una sola vez", async () => {
      const code = await requestCode();
      const results = await Promise.all([
        post("confirm", confirmation(code)),
        post("confirm", confirmation(code)),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
      expect(stripeUpdate).toHaveBeenCalledTimes(1);
      expect(await prisma.auditLog.count({ where: { action: "customer.email_changed" } })).toBe(1);
    });
  });
});
