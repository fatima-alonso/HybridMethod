// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InitialTestsFlow, type TestsFormData } from "./InitialTestsFlow";

/** Formulario de pruebas iniciales del cliente (Fase 12, RF-27, DECISIONS A47). */
const base: TestsFormData = {
  program: "hm-run",
  programName: "HM RUN",
  firstName: "Ana",
  editable: true,
  input: {},
  rows: [],
  comment: null,
  submittedAt: null,
  correctedAt: null,
  range: { minDate: "2026-12-08", maxDate: "2026-12-22" },
  expiresAt: "2027-01-21T18:00:00.000Z",
};
const submitted: TestsFormData = {
  ...base,
  input: { run5kTime: "25:30", run5kDate: "2026-12-20" },
  rows: [{ label: "Tiempo en 5 km", value: "25:30 min" }],
  comment: "Con viento",
  submittedAt: "2026-12-22T18:00:00.000Z",
};

const fetchMock = vi.fn();
const respond = (status: number, body: Record<string, unknown>) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
const show = (form: TestsFormData) => render(<InitialTestsFlow token="t1" initial={form} />);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastCall = () => {
  const [url, init] = fetchMock.mock.lastCall as [string, { body: string }];
  return { url, body: JSON.parse(init.body) as unknown };
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InitialTestsFlow", () => {
  it("no envía incompletos: marca cada campo y lleva el foco al primero", () => {
    show(base);
    click("Enviar resultados");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getAllByText("Este dato es obligatorio.")).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByLabelText("Tiempo en 5 km"));
  });

  it("guarda el avance con campos vacíos y muestra el ritmo mientras se escribe", async () => {
    respond(200, { success: true, form: base });
    show(base);
    type("Tiempo en 5 km", "25:30");
    expect(screen.getByText("Ritmo medio en 5 km: 5:06 min/km")).toBeTruthy();
    click("Guardar avance");
    await screen.findByText(/Avance guardado/);
    expect(lastCall()).toEqual({
      url: "/api/initial-tests/save",
      body: { token: "t1", results: { run5kTime: "25:30" }, comment: "" },
    });
    // Al seguir escribiendo, el aviso se quita: lo nuevo todavía no está guardado.
    type("Tiempo en 5 km", "25:31");
    expect(screen.queryByText(/Avance guardado/)).toBeNull();
  });

  it("envía, muestra lo enviado y permite corregir", async () => {
    respond(200, { success: true, form: submitted });
    show(base);
    type("Tiempo en 5 km", "25:30");
    type("Fecha de la marca de 5 km", "2026-12-20");
    click("Enviar resultados");
    await screen.findByRole("heading", { name: "Resultados enviados" });
    expect(lastCall().url).toBe("/api/initial-tests/submit");
    expect(screen.getByText("25:30 min")).toBeTruthy();
    expect(screen.getByText("Con viento")).toBeTruthy();

    click("Corregir resultados");
    expect(screen.queryByRole("button", { name: "Guardar avance" })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Tiempo en 5 km").value).toBe("25:30");
    click("Cancelar");
    expect(screen.getByRole("heading", { name: "Resultados enviados" })).toBeTruthy();
  });

  it("muestra los errores del servidor en su campo y conserva lo escrito", async () => {
    respond(400, {
      success: false,
      error: "invalid_input",
      message: "Revisa",
      fields: { "results.run5kDate": "Muy antigua." },
    });
    show({ ...base, input: submitted.input });
    click("Enviar resultados");
    await screen.findByText("Muy antigua.");
    expect(screen.getByLabelText<HTMLInputElement>("Tiempo en 5 km").value).toBe("25:30");

    fetchMock.mockRejectedValue(new Error("sin red"));
    click("Enviar resultados");
    await waitFor(() => expect(screen.getByText(/No hubo conexión/)).toBeTruthy());
  });

  it("con el plan entregado solo se ven los resultados", () => {
    show({ ...submitted, editable: false });
    expect(screen.getByRole("heading", { name: "Ya tienes tu plan" })).toBeTruthy();
    expect(screen.getByText("25:30 min")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    show({ ...base, editable: false });
    expect(screen.getByText(/ya no hace falta enviar/)).toBeTruthy();
  });

  it("el convertidor de kilos solo aparece con cargas y no llena los campos", () => {
    show(base);
    expect(screen.queryByLabelText("Kilos")).toBeNull();
    cleanup();
    show({ ...base, program: "hm-strength", programName: "HM STRENGTH" });
    type("Kilos", "100");
    expect(screen.getByText("= 220.5 lb")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Sentadilla, 5 repeticiones").value).toBe("");
  });
});
