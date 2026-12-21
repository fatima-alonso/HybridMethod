import { describe, expect, it } from "vitest";

import { PANEL_SESSION_TTL_MS, panelCookieName, panelCookieOptions } from "./panel-cookie";
import {
  clearedSessionCookieOptions,
  sessionCookieName,
  sessionCookieOptions,
} from "./session-cookie";

describe("cookie de sesión (Fase 9, DECISIONS A43)", () => {
  it("usa el prefijo __Host- solo en producción", () => {
    expect(sessionCookieName("hm_panel", true)).toBe("__Host-hm_panel");
    expect(sessionCookieName("hm_panel", false)).toBe("hm_panel");
    expect(panelCookieName(true)).toBe("__Host-hm_panel");
  });

  it("es httpOnly, SameSite=Lax, de toda la ruta y Secure en producción", () => {
    expect(sessionCookieOptions(60_000, true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
    expect(sessionCookieOptions(60_000, false).secure).toBe(false);
    expect(clearedSessionCookieOptions(true).maxAge).toBe(0);
  });

  it("la del panel dura 14 días (DECISIONS B20 a)", () => {
    expect(PANEL_SESSION_TTL_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(panelCookieOptions(true).maxAge).toBe(14 * 24 * 60 * 60);
  });
});
