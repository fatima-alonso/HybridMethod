import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";
import { contentSecurityPolicy, cspModeFromEnv, securityHeaders } from "./security-headers";

/** Encabezados de seguridad (Fase 7C, DECISIONS A36, SDD §9.5). */
describe("encabezados de seguridad", () => {
  const byKey = (headers: Array<{ key: string; value: string }>) =>
    Object.fromEntries(headers.map((h) => [h.key, h.value]));

  it("todas las rutas los llevan y no se anuncia Next.js", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    const global = rules.find((r) => r.source === "/:path*");
    expect(byKey(global!.headers)).toMatchObject({
      "Strict-Transport-Security": "max-age=63072000",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    // La regla global va primero: las de los enlaces privados la sobrescriben (`no-referrer`).
    expect(rules[0]?.source).toBe("/:path*");
    const transfer = rules.find((r) => r.source.startsWith("/transfer/confirm/"));
    expect(byKey(transfer!.headers)["Referrer-Policy"]).toBe("no-referrer");
  });

  it("la CSP permite Stripe, no permite iframes de otros sitios y va en modo Report-Only", () => {
    const headers = byKey(securityHeaders(false, "report-only"));
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    const csp = headers["Content-Security-Policy-Report-Only"]!;
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://js.stripe.com");
    expect(csp).toContain("frame-src https://js.stripe.com");
    expect(csp).toContain("connect-src 'self' https://api.stripe.com");
    // Hoja de estilos de Inter del formulario de pago, que Stripe.js descarga desde la página.
    expect(csp).toMatch(/connect-src [^;]*https:\/\/fonts\.googleapis\.com/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
  });

  it("CSP_MODE=enforce la vuelve obligatoria (DECISIONS A37)", () => {
    const headers = byKey(securityHeaders(false, "enforce"));
    expect(headers["Content-Security-Policy-Report-Only"]).toBeUndefined();
    expect(headers["Content-Security-Policy"]).toBe(contentSecurityPolicy(false));
  });

  it("CSP_MODE es report-only por defecto y rechaza valores desconocidos", () => {
    expect(cspModeFromEnv(undefined)).toBe("report-only");
    expect(cspModeFromEnv("")).toBe("report-only");
    expect(cspModeFromEnv("report-only")).toBe("report-only");
    expect(cspModeFromEnv("enforce")).toBe("enforce");
    expect(() => cspModeFromEnv("on")).toThrow(/CSP_MODE/);
  });

  it("no bloquea Apple Pay ni Google Pay del formulario de Stripe", () => {
    expect(byKey(securityHeaders(false))["Permissions-Policy"]).not.toContain("payment");
  });
});
