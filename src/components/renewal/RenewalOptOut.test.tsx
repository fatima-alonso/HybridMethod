// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RenewalOptOut } from "./RenewalOptOut";

const fetchMock = vi.fn();
const respond = (status: number, body: Record<string, unknown>) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
const stopButton = () => screen.queryByRole("button", { name: "Dejar de recibirlos" });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("dejar de recibir los recordatorios de renovación (Fase 16, DECISIONS A51)", () => {
  it("abrir la página no llama al servidor; el botón sí", async () => {
    respond(200, { success: true });
    render(<RenewalOptOut token="abc" optedOut={false} />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(stopButton()!);
    expect(await screen.findByText(/Ya no recibirás estos recordatorios/)).toBeTruthy();
    expect(stopButton()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/renewal-reminders/stop");
    expect(JSON.parse(init.body)).toEqual({ token: "abc" });
  });

  it("si ya los había quitado, lo dice y no ofrece el botón", () => {
    render(<RenewalOptOut token="abc" optedOut />);
    expect(screen.getByText(/Ya no recibirás estos recordatorios/)).toBeTruthy();
    expect(stopButton()).toBeNull();
  });

  it("si falla, muestra el error y se puede intentar de nuevo", async () => {
    respond(404, { success: false, error: "link_unavailable", message: "Ya venció." });
    render(<RenewalOptOut token="abc" optedOut={false} />);
    fireEvent.click(stopButton()!);
    expect(await screen.findByText("Ya venció.")).toBeTruthy();
    expect(stopButton()).toBeTruthy();
    fetchMock.mockRejectedValue(new TypeError("sin red"));
    fireEvent.click(stopButton()!);
    expect(await screen.findByText(/No hubo conexión/)).toBeTruthy();
  });
});
