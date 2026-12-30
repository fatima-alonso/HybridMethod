import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { panelCookieName } from "./lib/panel-cookie";
import { config, proxy } from "./proxy";

describe("proxy del panel (Fase 9)", () => {
  it("sin la cookie redirige a Entrar; con ella deja pasar (la página valida la sesión)", () => {
    const without = proxy(new NextRequest("http://localhost:3000/panel/clientes?filtro=activos"));
    expect(without.status).toBe(307);
    expect(without.headers.get("location")).toBe("http://localhost:3000/panel/entrar");

    const id = "3f0c2a52-6d3e-4b0a-9a53-0d6f1f0f7a11";
    const customer = proxy(new NextRequest(`http://localhost:3000/panel/clientes/${id}`));
    expect(customer.headers.get("location")).toBe(
      `http://localhost:3000/panel/entrar?cliente=${id}`,
    );

    const transfers = proxy(
      new NextRequest("http://localhost:3000/panel/transferencias?estado=vencidas"),
    );
    expect(transfers.headers.get("location")).toBe(
      "http://localhost:3000/panel/entrar?seccion=transferencias",
    );

    const waitlist = proxy(new NextRequest("http://localhost:3000/panel/lista-de-espera"));
    expect(waitlist.headers.get("location")).toBe(
      "http://localhost:3000/panel/entrar?seccion=lista",
    );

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
    expect(config.matcher).toEqual([
      "/panel/clientes",
      "/panel/clientes/:path*",
      "/panel/transferencias",
      "/panel/lista-de-espera",
    ]);
  });
});
