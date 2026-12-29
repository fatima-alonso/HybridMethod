import { describe, expect, it } from "vitest";

import { panelCustomerPath, panelLoginPath, pathAfterLogin } from "./panel-links";

const ID = "3f0c2a52-6d3e-4b0a-9a53-0d6f1f0f7a11";

describe("enlaces a la ficha del panel (DECISIONS A46)", () => {
  it("después de entrar vuelve a la ficha que se quería abrir", () => {
    expect(panelLoginPath({ customerId: ID })).toBe(`/panel/entrar?cliente=${ID}`);
    expect(pathAfterLogin({ cliente: ID }, "/panel/clientes")).toBe(panelCustomerPath(ID));
  });

  it("también vuelve a Transferencias (A49)", () => {
    expect(panelLoginPath({ section: "transferencias" })).toBe(
      "/panel/entrar?seccion=transferencias",
    );
    expect(pathAfterLogin({ seccion: "transferencias" }, "/panel/clientes")).toBe(
      "/panel/transferencias",
    );
  });

  it("ignora cualquier valor que no sea un id: no redirige a otro sitio", () => {
    for (const bad of [
      undefined,
      "",
      "https://malo.example",
      "//malo.example",
      `${ID}/../../x`,
      `${ID}@malo.example`,
      [ID, ID],
      "/panel/transferencias",
      "constructor",
    ]) {
      expect(pathAfterLogin({ cliente: bad, seccion: bad }, "/panel/clientes")).toBe(
        "/panel/clientes",
      );
    }
    expect(panelLoginPath({ customerId: "//malo.example" })).toBe("/panel/entrar");
    expect(panelLoginPath()).toBe("/panel/entrar");
  });
});
