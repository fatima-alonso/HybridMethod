// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));

const { RequestInitialTests } = await import("./RequestInitialTests");

const fetchMock = vi.fn();
const respond = (status: number, body: Record<string, unknown>) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  for (const mock of [fetchMock, refresh, replace]) mock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RequestInitialTests", () => {
  it("crea el enlace, lo muestra y lo copia", async () => {
    const url = "https://thm.example/pruebas/abc";
    respond(200, {
      success: true,
      url,
      programName: "HM RUN",
      expiresAt: "2027-01-21T18:00:00.000Z",
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<RequestInitialTests customerId="c1" open={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir pruebas iniciales" }));
    expect((await screen.findByLabelText<HTMLInputElement>("Enlace para el cliente")).value).toBe(
      url,
    );
    expect(refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace" }));
    await screen.findByText("Enlace copiado.");
    expect(writeText).toHaveBeenCalledWith(url);
    expect(screen.getByRole("button", { name: "Crear otro enlace" })).toBeTruthy();
  });

  it("cerrar solo quita el recuadro; cancelar pide confirmación y desactiva el enlace", async () => {
    respond(200, {
      success: true,
      url: "https://x/pruebas/a",
      programName: "HM RUN",
      expiresAt: "2027-01-21T18:00:00.000Z",
    });
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const view = render(<RequestInitialTests customerId="c1" open={false} />);
    click("Pedir pruebas iniciales");
    await screen.findByLabelText("Enlace para el cliente");
    view.rerender(<RequestInitialTests customerId="c1" open />);
    click("Cerrar");
    expect(screen.queryByLabelText("Enlace para el cliente")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    click("Cancelar enlace");
    click("No, dejarlo");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    respond(200, { success: true });
    click("Cancelar enlace");
    click("Sí, cancelar enlace");
    await screen.findByText("Enlace cancelado. Ya no funciona.");
    expect(fetchMock.mock.lastCall![0]).toBe("/api/panel/initial-tests/cancel");
    view.rerender(<RequestInitialTests customerId="c1" open={false} />);
    expect(screen.getByRole("button", { name: "Pedir pruebas iniciales" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar enlace" })).toBeNull();
  });

  it("sin sesión lleva a Entrar; con otro error lo muestra", async () => {
    respond(401, { success: false, error: "session_required", message: "" });
    render(<RequestInitialTests customerId="c1" open />);
    fireEvent.click(screen.getByRole("button", { name: "Crear otro enlace" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/panel/entrar"));

    respond(409, { success: false, error: "no_current_month", message: "Sin mes vigente." });
    fireEvent.click(screen.getByRole("button", { name: "Crear otro enlace" }));
    await screen.findByText("Sin mes vigente.");
  });
});
