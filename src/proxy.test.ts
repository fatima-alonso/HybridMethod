import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { panelCookieName } from "./lib/panel-cookie";
import { config, proxy } from "./proxy";

describe("proxy del panel (Fase 9)", () => {
  it("sin la cookie redirige a Entrar; con ella deja pasar (la página valida la sesión)", () => {
    const without = proxy(new NextRequest("http://localhost:3000/panel/clientes?filtro=activos"));
    expect(without.status).toBe(307);
    expect(without.headers.get("location")).toBe("http://localhost:3000/panel/entrar");

    const withCookie = proxy(
      new NextRequest("http://localhost:3000/panel/clientes", {
        headers: { cookie: `${panelCookieName(false)}=cualquier-valor` },
      }),
    );
    expect(withCookie.headers.get("location")).toBeNull();
    expect(withCookie.headers.get("x-middleware-next")).toBe("1");
  });

  it("usa el mismo nombre de cookie que la app y solo cubre las páginas con datos", () => {
    expect(panelCookieName(false)).toBe("hm_panel");
    expect(panelCookieName(true)).toBe("__Host-hm_panel");
    expect(config.matcher).toEqual(["/panel/clientes", "/panel/clientes/:path*"]);
  });
});
