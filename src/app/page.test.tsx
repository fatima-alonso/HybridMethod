// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ABOUT, HERO, SECTION_IDS } from "@/content/landing";
import { PROGRAMS } from "@/content/programs";
import type { LandingProgram } from "@/types/program";
import { formatPrice } from "@/utils/format";

import Home from "./page";

// La landing lee los programas de la BD (DECISIONS A14). Por defecto se simula una BD con el
// mismo contenido que el catálogo; algunas pruebas cambian lo que devuelve.
const catalogPrograms: LandingProgram[] = PROGRAMS.map((p) => ({
  slug: p.slug,
  name: p.name,
  description: p.description,
  monthlyPrice: p.monthlyPrice,
  subscriptionPrice: p.subscriptionPrice,
  currency: p.currency,
  summary: p.summary,
  highlights: p.highlights,
  featured: p.featured,
}));
let dbPrograms = catalogPrograms;
vi.mock("./landing-programs", () => ({
  getCachedLandingPrograms: async () => dbPrograms,
}));

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));

afterEach(() => {
  cleanup();
  searchParams = new URLSearchParams();
  dbPrograms = catalogPrograms;
});

describe("Landing (RF-01, RF-02, RF-03, SRS §4.2)", () => {
  it("incluye todas las secciones del SRS §4.2 con su encabezado", async () => {
    render(await Home());
    const expected: Array<[string, string | RegExp]> = [
      [SECTION_IDS.home, /THE HYBRID METHOD/],
      [SECTION_IDS.about, "About Me"],
      [SECTION_IDS.programs, "Our Programs"],
      [SECTION_IDS.howItWorks, "How It Works"],
      [SECTION_IDS.pricing, "Pricing"],
      [SECTION_IDS.application, "Athlete Application"],
      [SECTION_IDS.faq, "FAQ & Contact"],
    ];
    for (const [id, heading] of expected) {
      const section = document.getElementById(id);
      expect(section, `falta la sección #${id}`).not.toBeNull();
      expect(within(section!).getAllByRole("heading")[0].textContent).toMatch(heading);
    }
  });

  it("About Me muestra el texto de Ferro y los cuatro indicadores de autoridad", async () => {
    render(await Home());
    const about = document.getElementById(SECTION_IDS.about)!;
    expect(about.textContent).toContain("Experience beyond the trend.");
    expect(about.textContent).toContain("Founder & Head Coach");
    expect(about.textContent).not.toContain("[Texto de relleno]");
    const terms = within(about)
      .getAllByRole("term")
      .map((dt) => dt.textContent);
    expect(terms).toEqual([
      "Years of Experience",
      "Training Studios",
      "Individualized Approach",
      "Athletic Development",
    ]);
    for (const value of ["15+", "2", "100%", "360°"]) {
      expect(within(about).getByText(value).tagName).toBe("DD");
    }
  });

  it("muestra el precio completo y el de suscripción, sin decir que es el mismo (DECISIONS A18)", async () => {
    render(await Home());
    const pricing = document.getElementById(SECTION_IDS.pricing)!;
    for (const price of ["1,080", "1,350", "1,620"]) {
      const matches = within(pricing).getAllByText(
        (text) => text.includes(price) && text.includes("con suscripción"),
      );
      expect(matches.length).toBeGreaterThan(0);
    }
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("mismo precio");
    expect(text).not.toContain("precio es el mismo");
    expect(text).not.toContain("IVA");
  });

  it("tiene un solo h1", async () => {
    render(await Home());
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("muestra los tres programas con su descripción y precio (RF-02)", async () => {
    render(await Home());
    const programs = document.getElementById(SECTION_IDS.programs)!;
    for (const program of PROGRAMS) {
      const card = within(programs).getByRole("article", { name: program.name });
      expect(within(card).getByText(program.summary)).toBeTruthy();
      expect(
        within(card).getByText(formatPrice(program.monthlyPrice, program.currency)),
      ).toBeTruthy();
    }
  });

  it("muestra el precio que hay en la BD, no el del código (DECISIONS A14)", async () => {
    dbPrograms = catalogPrograms.map((p) =>
      p.slug === "hm-run" ? { ...p, monthlyPrice: "1350.50" } : p,
    );
    render(await Home());
    const card = within(document.getElementById(SECTION_IDS.programs)!).getByRole("article", {
      name: "HM RUN",
    });
    expect(within(card).getByText(formatPrice("1350.50", "MXN"))).toBeTruthy();
  });

  it("no muestra ni deja elegir un programa inactivo en la BD", async () => {
    dbPrograms = catalogPrograms.filter((p) => p.slug !== "hm-strength");
    searchParams = new URLSearchParams("programa=hm-strength");
    render(await Home());
    expect(screen.queryByRole("article", { name: "HM STRENGTH" })).toBeNull();
    expect(screen.queryByRole("radio", { name: /HM STRENGTH/ })).toBeNull();
    for (const input of screen.getAllByRole("radio") as HTMLInputElement[]) {
      expect(input.checked).toBe(false);
    }
  });

  it("el CTA de cada programa lleva al formulario con el programa preseleccionado (RF-03)", async () => {
    render(await Home());
    for (const program of PROGRAMS) {
      const links = screen.getAllByRole("link", { name: new RegExp(program.name) });
      const hrefs = links.map((link) => link.getAttribute("href"));
      expect(hrefs).toContain(`/?programa=${program.slug}#${SECTION_IDS.application}`);
    }
  });

  it("preselecciona el programa que viene en la URL", async () => {
    searchParams = new URLSearchParams("programa=hm-complete");
    render(await Home());
    expect((screen.getByRole("radio", { name: /HM COMPLETE/ }) as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("ignora un programa desconocido en la URL", async () => {
    searchParams = new URLSearchParams("programa=hm-yoga");
    render(await Home());
    for (const input of screen.getAllByRole("radio") as HTMLInputElement[]) {
      expect(input.checked).toBe(false);
    }
  });

  it("muestra el contacto por WhatsApp con FERRO_WHATSAPP_NUMBER", async () => {
    vi.stubEnv("FERRO_WHATSAPP_NUMBER", "5215512345678");
    render(await Home());
    const link = screen.getByRole("link", { name: /Escribir por WhatsApp/ });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5215512345678\?text=/);
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("sin FERRO_WHATSAPP_NUMBER indica que el contacto está pendiente", async () => {
    vi.stubEnv("FERRO_WHATSAPP_NUMBER", "");
    render(await Home());
    expect(screen.queryByRole("link", { name: /Escribir por WhatsApp/ })).toBeNull();
    expect(screen.getByText(/pendiente de configurar/)).toBeTruthy();
  });

  it("muestra las fotos de la marca con texto alternativo, sin imágenes pendientes", async () => {
    render(await Home());
    expect(document.querySelectorAll('[data-placeholder="image"]')).toHaveLength(0);
    const hero = screen.getByAltText(HERO.imageAlt);
    expect(hero.getAttribute("src")).toMatch(/hero-ferro/);
    expect(screen.getByAltText(ABOUT.imageAlt).getAttribute("src")).toMatch(/about-ferro/);
  });
});
