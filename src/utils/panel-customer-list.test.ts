import { describe, expect, it } from "vitest";

import {
  countCustomers,
  customerListHref,
  matchesCustomerQuery,
  normalizeCustomerQuery,
  parseCustomerFilter,
  selectCustomers,
  testsOverdue,
  type CustomerListItem,
} from "./panel-customer-list";

function item(overrides: Partial<CustomerListItem> & { fullName: string }): CustomerListItem {
  return {
    email: `${overrides.fullName.split(" ")[0]!.toLowerCase()}@example.com`,
    active: true,
    pendingPlan: false,
    planUrgency: 0,
    testsWaitingDays: null,
    coverageEndTime: 0,
    ...overrides,
  };
}

const ana = item({
  fullName: "Ana María García",
  pendingPlan: true,
  planUrgency: 2,
  coverageEndTime: 30,
});
const jose = item({
  fullName: "José Pérez",
  email: "jperez@correo.mx",
  pendingPlan: true,
  planUrgency: 5,
  coverageEndTime: 20,
});
const luis = item({ fullName: "Luis Torres", coverageEndTime: 10, testsWaitingDays: 0 });
const marta = item({ fullName: "Marta Ruiz", active: false, coverageEndTime: 5 });
const beto = item({ fullName: "Beto Alanís", active: false, coverageEndTime: 8 });
const all = [ana, jose, luis, marta, beto];

describe("búsqueda de clientes del panel", () => {
  it("encuentra con el nombre a medias, sin acentos y sin importar mayúsculas", () => {
    expect(matchesCustomerQuery(jose, "jo")).toBe(true);
    expect(matchesCustomerQuery(jose, "JOSE")).toBe(true);
    expect(matchesCustomerQuery(ana, "garc")).toBe(true);
    expect(matchesCustomerQuery(ana, "jo")).toBe(false);
  });

  it("acepta varias palabras en cualquier orden, en el nombre o el correo", () => {
    expect(matchesCustomerQuery(ana, "gar ana")).toBe(true);
    expect(matchesCustomerQuery(ana, "  ana   maria ")).toBe(true);
    expect(matchesCustomerQuery(jose, "jperez@correo")).toBe(true);
    expect(matchesCustomerQuery(ana, "ana perez")).toBe(false);
  });

  it("una búsqueda vacía o de solo espacios no filtra", () => {
    expect(matchesCustomerQuery(luis, "")).toBe(true);
    expect(matchesCustomerQuery(luis, "   ")).toBe(true);
  });

  it("recorta la búsqueda a 100 caracteres", () => {
    expect(normalizeCustomerQuery(` ${"a".repeat(150)} `)).toHaveLength(100);
    expect(normalizeCustomerQuery(undefined)).toBe("");
  });
});

describe("filtros y orden", () => {
  it("cuenta cada filtro, también con búsqueda", () => {
    expect(countCustomers(all)).toEqual({
      pendientes: 2,
      pruebas: 1,
      activos: 3,
      inactivos: 2,
      todos: 5,
    });
    expect(countCustomers(all, "ma")).toEqual({
      pendientes: 1,
      pruebas: 0,
      activos: 1,
      inactivos: 1,
      todos: 2,
    });
  });

  it("ordena lo más urgente primero en cada filtro", () => {
    expect(selectCustomers(all, "pendientes").map((c) => c.fullName)).toEqual([
      "José Pérez",
      "Ana María García",
    ]);
    expect(selectCustomers(all, "activos").map((c) => c.fullName)).toEqual([
      "Luis Torres",
      "José Pérez",
      "Ana María García",
    ]);
    expect(selectCustomers(all, "inactivos").map((c) => c.fullName)).toEqual([
      "Beto Alanís",
      "Marta Ruiz",
    ]);
    expect(selectCustomers(all, "todos", "r").map((c) => c.fullName)).toEqual([
      "Ana María García",
      "José Pérez",
      "Luis Torres",
      "Marta Ruiz",
    ]);
  });

  it("esperando pruebas: primero quien lleva más días; se resalta desde 5 días hábiles", () => {
    const waiting = [0, 6, 4].map((days) =>
      item({ fullName: `Espera ${days}`, testsWaitingDays: days }),
    );
    expect(selectCustomers([ana, ...waiting], "pruebas").map((c) => c.testsWaitingDays)).toEqual([
      6, 4, 0,
    ]);
    expect([4, 5].map(testsOverdue)).toEqual([false, true]);
  });

  it("no cambia el arreglo original", () => {
    const copy = [...all];
    selectCustomers(all, "todos");
    expect(all).toEqual(copy);
  });

  it("filtro por defecto y URL de la lista", () => {
    expect(parseCustomerFilter("activos")).toBe("activos");
    expect(parseCustomerFilter("otro")).toBe("pendientes");
    expect(customerListHref("activos", " ana ")).toBe("/panel/clientes?filtro=activos&q=ana");
    expect(customerListHref("todos", "  ")).toBe("/panel/clientes?filtro=todos");
  });
});
