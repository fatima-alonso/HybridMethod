// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { metadata } from "./layout";
import NotFound from "./not-found";
import robots, { DISALLOWED_PATHS } from "./robots";
import sitemap from "./sitemap";

// `next/font/google` solo funciona dentro del compilador de Next.js.
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "" });
  return { Inter: font, Barlow_Condensed: font };
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

/** SEO, Open Graph, sitemap, robots y 404 (Fase 8). */
describe("SEO del sitio", () => {
  it("el sitemap solo lista las páginas públicas, con la URL de APP_URL", () => {
    vi.stubEnv("APP_URL", "https://thehybridmethod.mx/");
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://thehybridmethod.mx",
      "https://thehybridmethod.mx/privacidad",
      "https://thehybridmethod.mx/condiciones",
    ]);
  });

  it("robots.txt apunta al sitemap y no rastrea la API ni los enlaces privados", () => {
    vi.stubEnv("APP_URL", "https://thehybridmethod.mx");
    const result = robots();
    expect(result.sitemap).toBe("https://thehybridmethod.mx/sitemap.xml");
    expect(result.rules).toMatchObject({ userAgent: "*", allow: "/" });
    for (const path of [
      "/api/",
      "/transfer/",
      "/plan/",
      "/pruebas/",
      "/recordatorios/",
      "/lugar/",
      "/pago/",
      "/suscripcion",
      "/panel",
    ]) {
      expect(DISALLOWED_PATHS).toContain(path);
    }
  });

  it("los metadatos tienen URL base, plantilla de título y Open Graph en español", () => {
    expect(metadata.metadataBase).toBeInstanceOf(URL);
    expect(metadata.title).toMatchObject({ template: "%s · THE HYBRID METHOD" });
    expect(metadata.openGraph).toMatchObject({ locale: "es_MX", siteName: "THE HYBRID METHOD" });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("la página 404 lleva de vuelta al inicio", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { level: 1, name: "Esta página no existe" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Volver al inicio" }).getAttribute("href")).toBe("/");
  });
});
