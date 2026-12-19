import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ApprovalPinNotConfiguredError, hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

const sendPanelLoginCodeEmail = vi.fn();
const sendVerificationCodeEmail = vi.fn();
vi.mock("./email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./email.service")>()),
  sendPanelLoginCodeEmail: (...args: unknown[]) => sendPanelLoginCodeEmail(...args),
  sendVerificationCodeEmail: (...args: unknown[]) => sendVerificationCodeEmail(...args),
}));

const {
  confirmPanelLogin,
  getPanelSession,
  logoutAllPanelSessions,
  logoutPanel,
  requestPanelLoginCode,
} = await import("./panel-auth.service");
const { confirmVerificationCode, requestVerificationCode } = await import("./verification.service");

const FERRO = "ferro@example.com";
const PIN = "482917";
const MINUTE = 60_000;

describe.skipIf(!testDatabaseUrl)(
  "inicio de sesión del panel (Fase 9, DECISIONS B20 a, A43)",
  () => {
    const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
    const now = new Date("2026-12-18T16:00:00Z");
    let pinHash: string;

    beforeAll(async () => {
      pinHash = await hashApprovalPin(PIN, 4);
    });
    beforeEach(async () => {
      await truncateAll(prisma);
      vi.stubEnv("PANEL_LOGIN_EMAIL", FERRO);
      resetConfigCache();
      sendPanelLoginCodeEmail.mockReset().mockResolvedValue({ mode: "console" });
      sendVerificationCodeEmail.mockReset().mockResolvedValue({ mode: "console" });
    });
    afterAll(async () => {
      resetConfigCache();
      await prisma.$disconnect();
    });

    const lastCode = () =>
      (sendPanelLoginCodeEmail.mock.calls.at(-1)?.[0] as { code: string } | undefined)?.code ?? "";
    const login = (input: Partial<{ email: string; code: string; pin: string }>, at = now) =>
      confirmPanelLogin(
        { email: FERRO, code: lastCode(), pin: PIN, ...input },
        { ip: "203.0.113.5", userAgent: "vitest" },
        prisma,
        at,
        pinHash,
      );
    const audits = (action: string) => prisma.auditLog.findMany({ where: { action } });

    describe("pedir el código", () => {
      it("solo el correo autorizado recibe un código; cualquier otro, la misma respuesta y nada", async () => {
        expect(await requestPanelLoginCode(" Ferro@Example.com ", prisma, now)).toEqual({
          status: "sent",
        });
        expect(sendPanelLoginCodeEmail).toHaveBeenCalledTimes(1);
        expect(sendPanelLoginCodeEmail.mock.calls[0]?.[0]).toMatchObject({ to: FERRO });
        const stored = await prisma.oTPVerification.findFirstOrThrow();
        expect(stored).toMatchObject({ purpose: "panel_login", email: FERRO });
        expect(stored.codeHash).not.toContain(lastCode());

        expect(await requestPanelLoginCode("intruso@example.com", prisma, now)).toEqual({
          status: "sent",
        });
        expect(sendPanelLoginCodeEmail).toHaveBeenCalledTimes(1);
        expect(await prisma.oTPVerification.count()).toBe(1);
      });

      it("los límites por correo son iguales para el autorizado y para cualquier otro", async () => {
        for (const email of [FERRO, "intruso@example.com"]) {
          expect(await requestPanelLoginCode(email, prisma, now)).toEqual({ status: "sent" });
          expect(await requestPanelLoginCode(email, prisma, now)).toMatchObject({
            status: "rate_limited",
          });
        }
      });

      it("sin PANEL_LOGIN_EMAIL nadie recibe un código", async () => {
        vi.stubEnv("PANEL_LOGIN_EMAIL", "");
        resetConfigCache();
        vi.spyOn(console, "warn").mockImplementation(() => {});
        expect(await requestPanelLoginCode(FERRO, prisma, now)).toEqual({ status: "sent" });
        expect(sendPanelLoginCodeEmail).not.toHaveBeenCalled();
      });
    });

    describe("entrar con código y PIN", () => {
      it("con los dos correctos abre una sesión de 14 días y lo registra en la bitácora", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        const result = await login({});
        expect(result.status).toBe("signed_in");
        if (result.status !== "signed_in") return;
        expect(result.session.expiresAt).toEqual(new Date(now.getTime() + 14 * 24 * 60 * MINUTE));
        expect(await getPanelSession(result.token, prisma, now)).not.toBeNull();
        const [audit] = await audits("admin.login");
        expect(audit).toMatchObject({
          actor: "ferro",
          entityType: "AuthSession",
          entityId: result.session.id,
          ip: "203.0.113.5",
        });
        expect(JSON.stringify(audit)).not.toContain(result.token);
        expect(JSON.stringify(audit)).not.toContain(PIN);
      });

      it("un código ya usado no vuelve a servir", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        expect((await login({})).status).toBe("signed_in");
        expect(await login({})).toEqual({ status: "failed", reason: "expired" });
      });

      it("un código incorrecto falla y cuenta un intento", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        const wrong = lastCode() === "000000" ? "111111" : "000000";
        expect(await login({ code: wrong })).toEqual({ status: "failed", reason: "invalid" });
        expect((await audits("admin.login_failed"))[0]?.metadata).toEqual({ reason: "invalid" });
        expect((await login({})).status).toBe("signed_in");
      });

      it("un PIN incorrecto falla sin gastar el código; a los 5 intentos el código deja de servir", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        for (let i = 0; i < 4; i += 1) {
          expect(await login({ pin: "999999" })).toEqual({ status: "failed", reason: "invalid" });
        }
        expect(await login({ pin: "999999" })).toEqual({
          status: "failed",
          reason: "too_many_attempts",
        });
        expect(await login({})).toEqual({ status: "failed", reason: "too_many_attempts" });
        expect(await prisma.authSession.count()).toBe(0);
      });

      it("un código vencido no sirve", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        expect(await login({}, new Date(now.getTime() + 11 * MINUTE))).toEqual({
          status: "failed",
          reason: "expired",
        });
      });

      it("otro correo no entra aunque traiga un código y el PIN correctos", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        expect(await login({ email: "intruso@example.com" })).toEqual({
          status: "failed",
          reason: "unauthorized_email",
        });
        const [audit] = await audits("admin.login_failed");
        expect(JSON.stringify(audit)).not.toContain("intruso");
      });

      it("el código de un cliente no abre el panel y el del panel no verifica a un cliente", async () => {
        await requestVerificationCode(FERRO, prisma, now);
        const customerCode = (sendVerificationCodeEmail.mock.calls[0]?.[0] as { code: string })
          .code;
        expect(await login({ code: customerCode })).toEqual({
          status: "failed",
          reason: "expired",
        });

        await requestPanelLoginCode(FERRO, prisma, new Date(now.getTime() + 2 * MINUTE));
        const panelCode = lastCode();
        expect(
          await confirmVerificationCode(
            FERRO,
            panelCode,
            prisma,
            new Date(now.getTime() + 3 * MINUTE),
          ),
        ).toMatchObject({ status: customerCode === panelCode ? "verified" : "invalid" });
        // Pedir el del panel no anuló el del cliente, ni al revés.
        expect(
          (await login({ code: panelCode }, new Date(now.getTime() + 3 * MINUTE))).status,
        ).toBe("signed_in");
      });

      it("sin el hash del PIN no gasta el código y avisa", async () => {
        await requestPanelLoginCode(FERRO, prisma, now);
        await expect(
          confirmPanelLogin(
            { email: FERRO, code: lastCode(), pin: PIN },
            {},
            prisma,
            now,
            undefined,
          ),
        ).rejects.toBeInstanceOf(ApprovalPinNotConfiguredError);
        expect((await prisma.oTPVerification.findFirstOrThrow()).attempts).toBe(0);
      });
    });

    describe("cerrar sesión", () => {
      async function signedIn(at = now) {
        await requestPanelLoginCode(FERRO, prisma, at);
        const result = await login({}, at);
        if (result.status !== "signed_in") throw new Error("no entró");
        return result;
      }

      it("cerrar sesión invalida solo este dispositivo y queda en la bitácora", async () => {
        const a = await signedIn();
        const b = await signedIn(new Date(now.getTime() + 2 * MINUTE));
        await logoutPanel(a.token, {}, prisma, now);
        expect(await getPanelSession(a.token, prisma, now)).toBeNull();
        expect(await getPanelSession(b.token, prisma, now)).not.toBeNull();
        expect((await audits("admin.logout"))[0]?.metadata).toEqual({ scope: "this_device" });
        // Cerrar una sesión que ya no existe no hace nada.
        await logoutPanel(a.token, {}, prisma, now);
        expect(await audits("admin.logout")).toHaveLength(1);
      });

      it("cerrar todas las sesiones deja fuera a todos los dispositivos", async () => {
        const a = await signedIn();
        const b = await signedIn(new Date(now.getTime() + 2 * MINUTE));
        const later = new Date(now.getTime() + 3 * MINUTE);
        expect(await logoutAllPanelSessions(a.session, {}, prisma, later)).toBe(2);
        expect(await getPanelSession(a.token, prisma, later)).toBeNull();
        expect(await getPanelSession(b.token, prisma, later)).toBeNull();
        expect((await audits("admin.logout"))[0]?.metadata).toEqual({
          scope: "all_devices",
          closed: 2,
        });
      });
    });
  },
);
