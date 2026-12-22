// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CustomerList, type CustomerListEntry } from "./CustomerList";

function entry(
  overrides: Partial<CustomerListEntry> & { id: string; fullName: string },
): CustomerListEntry {
  return {
    email: `${overrides.id}@example.com`,
    active: true,
    pendingPlan: false,
    planUrgency: 0,
    planLabel: null,
    testsWaitingDays: null,
    testsLabel: null,
    coverageEndTime: 0,
    coverageEndLabel: "31 de diciembre de 2026",
    programName: "Hybrid Athlete",
    paymentType: "subscription",
    whatsappHref: "https://wa.me/5215512345678",
    ...overrides,
  };
}

const customers = [
  entry({ id: "ana", fullName: "Ana María García", pendingPlan: true, planUrgency: 2 }),
  entry({
    id: "jose",
    fullName: "José Pérez",
    pendingPlan: true,
    planUrgency: 4,
    planLabel: "Sin plan · 4 días hábiles",
  }),
  entry({ id: "luis", fullName: "Luis Torres" }),
  entry({ id: "marta", fullName: "Marta Ruiz", active: false }),
];

function names(): string[] {
  return screen
    .queryAllByRole("link", { name: /^Ver ficha de / })
    .map((link) => link.getAttribute("aria-label")!.replace("Ver ficha de ", ""));
}

function tab(name: RegExp) {
  return within(screen.getByRole("navigation", { name: "Filtros" })).getByRole("link", { name });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/panel/clientes");
});
afterEach(cleanup);

describe("CustomerList", () => {
  it("busca mientras se escribe, con el nombre a medias y sin acentos", () => {
    render(<CustomerList customers={customers} initialFilter="todos" initialQuery="" />);
    expect(names()).toEqual(["Ana María García", "José Pérez", "Luis Torres", "Marta Ruiz"]);

    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "j" } });
    expect(names()).toEqual(["José Pérez"]);
    fireEvent.change(search, { target: { value: "jose" } });
    expect(names()).toEqual(["José Pérez"]);
    expect(window.location.search).toBe("?filtro=todos&q=jose");

    fireEvent.change(search, { target: { value: "zz" } });
    expect(names()).toEqual([]);
    expect(screen.getByText("Ningún cliente coincide con «zz».")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(document.activeElement).toBe(search);
    expect((search as HTMLInputElement).value).toBe("");
    expect(names()).toHaveLength(4);
    expect(window.location.search).toBe("?filtro=todos");
  });

  it("no necesita botón de buscar: Enter no recarga la página", () => {
    render(<CustomerList customers={customers} initialFilter="todos" initialQuery="" />);
    expect(screen.queryByRole("button", { name: "Buscar" })).toBeNull();
    const form = screen.getByRole("search");
    const event = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("cambia de filtro al momento y los conteos siguen la búsqueda", () => {
    render(<CustomerList customers={customers} initialFilter="pendientes" initialQuery="" />);
    expect(names()).toEqual(["José Pérez", "Ana María García"]);
    expect(screen.getByText("Sin plan · 4 días hábiles")).toBeTruthy();
    expect(tab(/Pendientes de plan/).getAttribute("aria-current")).toBe("page");

    fireEvent.click(tab(/Inactivos/));
    expect(names()).toEqual(["Marta Ruiz"]);
    expect(tab(/Inactivos/).getAttribute("aria-current")).toBe("page");
    expect(window.location.search).toBe("?filtro=inactivos");

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ana" } });
    expect(tab(/Pendientes de plan/).textContent).toContain("1");
    expect(tab(/Inactivos/).textContent).toContain("0");
    expect(tab(/Inactivos/).getAttribute("href")).toBe("/panel/clientes?filtro=inactivos&q=ana");
  });

  it("resalta a quien lleva 5 días hábiles o más sin enviar sus pruebas", () => {
    const waiting = [
      entry({ id: "a", fullName: "Ana", testsWaitingDays: 4, testsLabel: "4 días" }),
      entry({ id: "b", fullName: "Beto", testsWaitingDays: 5, testsLabel: "5 días" }),
      entry({ id: "c", fullName: "Carla" }),
    ];
    render(<CustomerList customers={waiting} initialFilter="pruebas" initialQuery="" />);
    expect(names()).toEqual(["Beto", "Ana"]);
    expect(screen.getByText("5 días").className).toContain("bg-volt");
    expect(screen.getByText("4 días").className).not.toContain("bg-volt");
  });

  it("arranca con el filtro y la búsqueda de la URL", () => {
    render(<CustomerList customers={customers} initialFilter="activos" initialQuery="luis" />);
    expect(names()).toEqual(["Luis Torres"]);
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("luis");
  });
});
