// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));

const { LatestBlockActions, RegisterDelivery } = await import("./PlanBlockActions");

const range = { minDate: "2026-12-01", maxDate: "2026-12-14" };
const fetchMock = vi.fn();

function respond(status: number, body: Record<string, unknown>) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}
const sent = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string) as unknown;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RegisterDelivery", () => {
  function open() {
    render(
      <RegisterDelivery
        customerId="c1"
        latestBlockId="b1"
        highlighted
        range={range}
        previousEndsOn="2026-12-16"
      />,
    );
    click("Registrar entrega");
  }

  it("pide la duración, calcula los días y registra", async () => {
    respond(200, { success: true });
    open();
    click("Guardar entrega");
    expect(screen.getByText("Elige cuántas semanas dura el plan.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("4 semanas"));
    expect(
      screen.getByText("El plan va del 17 de diciembre de 2026 al 13 de enero de 2027."),
    ).toBeTruthy();
    expect(screen.getByText("Empieza cuando termina el plan anterior.")).toBeTruthy();

    click("Guardar entrega");
    await screen.findByText("Entrega registrada.");
    expect(sent()).toEqual({
      customerId: "c1",
      latestBlockId: "b1",
      deliveredOn: "2026-12-14",
      weeks: 4,
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("«Otra» acepta de 1 a 12 semanas", async () => {
    respond(409, { success: false, error: "stale_block", message: "Las entregas cambiaron." });
    open();
    fireEvent.click(screen.getByLabelText("Otra"));
    const other = screen.getByLabelText("¿Cuántas semanas?");
    for (const value of ["", "0", "13"]) {
      fireEvent.change(other, { target: { value } });
      click("Guardar entrega");
      expect(screen.getByText("Escribe un número de 1 a 12 semanas.")).toBeTruthy();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(other, { target: { value: "8" } });
    click("Guardar entrega");
    await screen.findByText("Las entregas cambiaron.");
    expect(sent()).toMatchObject({ weeks: 8 });
  });

  it("no envía una fecha fuera del rango", () => {
    open();
    fireEvent.click(screen.getByLabelText("3 semanas"));
    fireEvent.change(screen.getByLabelText("Fecha de entrega"), {
      target: { value: "2026-12-15" },
    });
    click("Guardar entrega");
    expect(screen.getByText(/Elige una fecha entre el 1 de diciembre/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("LatestBlockActions", () => {
  beforeEach(() => {
    render(
      <LatestBlockActions
        blockId="b1"
        deliveredOn="2026-12-07"
        weeks={8}
        range={range}
        previousEndsOn={null}
      />,
    );
  });

  it("corregir arranca con los datos actuales", async () => {
    respond(200, { success: true });
    click("Corregir entrega");
    expect((screen.getByLabelText("¿Cuántas semanas?") as HTMLInputElement).value).toBe("8");
    fireEvent.click(screen.getByLabelText("5 semanas"));
    click("Guardar corrección");
    await screen.findByText("Entrega corregida.");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/panel/deliveries/correct");
    expect(sent()).toEqual({ blockId: "b1", deliveredOn: "2026-12-07", weeks: 5 });
  });

  it("quitar pide confirmación; sin sesión lleva a Entrar", async () => {
    respond(401, { success: false, error: "session_required" });
    click("Quitar este registro");
    expect(fetchMock).not.toHaveBeenCalled();
    click("Sí, quitar");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/panel/entrar"));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/panel/deliveries/remove");
    expect(sent()).toEqual({ blockId: "b1" });
  });
});
