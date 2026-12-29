// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TransferList, type TransferListEntry } from "./TransferList";

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();
const ID = "3f0c2a52-6d3e-4b0a-9a53-0d6f1f0f7a11";

function entry(overrides: Partial<TransferListEntry> = {}): TransferListEntry {
  return {
    contractId: ID,
    reference: "HM-2026-000042",
    customerName: "Ana López",
    customerEmail: "ana@example.com",
    profileHref: null,
    whatsappHref: "https://wa.me/525512345678",
    programSlug: "hm-run",
    programName: "HM RUN",
    amount: "1200.00",
    amountLabel: "$1,200 MXN",
    waitingLabel: "Hace 2 días",
    requestedLabel: "Solicitada el 22 de noviembre de 2026",
    ...overrides,
  };
}
const respond = (status: number, body: object) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const empty = <p>No hay transferencias</p>;

function submit(pin: string) {
  fireEvent.change(screen.getByLabelText("Tu PIN"), { target: { value: pin } });
  click("Sí, confirmar pago");
}

beforeEach(() => {
  fetchMock.mockReset();
  router.refresh.mockReset();
  router.replace.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TransferList (Fase 14, DECISIONS A49)", () => {
  it("abrir y cancelar no envía nada; sin un PIN válido tampoco", () => {
    render(<TransferList transfers={[entry()]} empty={empty} />);
    click("Confirmar pago de HM-2026-000042");
    expect(screen.getByText("¿Recibiste $1,200 MXN de Ana López?")).toBeTruthy();
    submit("12");
    expect(screen.getByText(/de 6 a 12 dígitos/)).toBeTruthy();
    click("Cancelar");
    expect(screen.queryByLabelText("Tu PIN")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirma con el PIN y conserva el resultado cuando la fila desaparece", async () => {
    respond(200, {
      success: true,
      status: "active",
      serviceStartDate: "2026-11-24T16:30:00.000Z",
      serviceEndDate: "2026-12-24T16:30:00.000Z",
    });
    const view = render(<TransferList transfers={[entry()]} empty={empty} />);
    click("Confirmar pago de HM-2026-000042");
    submit("482917");
    await screen.findByText(/Pago de Ana López confirmado/);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/panel/transfers/confirm");
    expect(JSON.parse(String(init.body))).toEqual({
      contractId: ID,
      programSlug: "hm-run",
      amount: "1200.00",
      pin: "482917",
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    view.rerender(<TransferList transfers={[]} empty={empty} />);
    expect(screen.getByRole("status").textContent).toContain("24 de diciembre de 2026");
    expect(screen.getByText("No hay transferencias")).toBeTruthy();
  });

  it("un PIN incorrecto deja el formulario abierto y vacío", async () => {
    respond(403, { success: false, error: "invalid_pin", message: "PIN incorrecto. Te quedan 4." });
    render(<TransferList transfers={[entry()]} empty={empty} />);
    click("Confirmar pago de HM-2026-000042");
    submit("111222");
    await screen.findByText("PIN incorrecto. Te quedan 4.");
    expect(screen.getByLabelText<HTMLInputElement>("Tu PIN").value).toBe("");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("si la contratación cambió, cierra el PIN y vuelve a cargar la lista", async () => {
    respond(409, { success: false, error: "stale_transfer", message: "El cliente la cambió." });
    render(<TransferList transfers={[entry()]} empty={empty} />);
    click("Confirmar pago de HM-2026-000042");
    submit("482917");
    await screen.findByText("El cliente la cambió.");
    expect(screen.queryByLabelText("Tu PIN")).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("sin sesión lleva a Entrar y de ahí a Transferencias", async () => {
    respond(401, { success: false, error: "session_required", message: "Vuelve a entrar." });
    render(<TransferList transfers={[entry()]} empty={empty} />);
    click("Confirmar pago de HM-2026-000042");
    submit("482917");
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/panel/entrar?seccion=transferencias"),
    );
  });
});
