// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WaitlistPanel } from "./WaitlistPanel";

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const fetchMock = vi.fn();

const respond = (status: number, body: object) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const lastCall = () => {
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
  return { url, body: JSON.parse(String(init.body)) as unknown };
};
const entry = (id: string, name: string) => ({
  id,
  name,
  email: `${id}@example.com`,
  programName: "HM RUN",
  paymentLabel: "Pago único",
  since: "28 dic",
  offer: null,
});

function show(props: Partial<Parameters<typeof WaitlistPanel>[0]> = {}) {
  render(
    <WaitlistPanel
      quota={{ clients: 1, friends: 1 }}
      places={[{ kind: "client", state: "active", name: "Eva Ruiz" }]}
      entries={[entry("beto", "Beto López"), entry("caro", "Caro Díaz")]}
      invitations={[{ id: "inv", email: "dani@example.com", signedUp: false, since: "28 dic" }]}
      {...props}
    />,
  );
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

describe("WaitlistPanel (Fase 17, DECISIONS A53)", () => {
  it("admitir advierte del cupo lleno y de a quién se adelanta; como amigo, no", async () => {
    show();
    click("Admitir a Caro Díaz");
    expect(screen.getByText(/2 lugares ocupados de 1.*antes que Beto López/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Admitir de todos modos" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.queryByText(/antes que Beto/)).toBeNull();
    respond(200, { success: true, expiresAt: "2027-01-01T16:00:00.000Z" });
    click("Admitir");
    await screen.findByText(/apartado hasta el 1 de enero a las 10:00/);
    expect(lastCall()).toEqual({
      url: "/api/panel/waitlist/admit",
      body: { entryId: "caro", friend: true, confirmOver: false },
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("cancelar no envía nada", () => {
    show();
    click("Admitir a Beto López");
    click("Cancelar");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("si el cupo se llenó mientras tanto, cierra la ventana y vuelve a leer la lista", async () => {
    show({ places: [] });
    click("Admitir a Beto López");
    respond(409, { error: "quota_full", message: "El cupo se llenó." });
    click("Admitir");
    await screen.findByText("El cupo se llenó.");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("invita a un amigo y quita una invitación después de confirmarlo", async () => {
    show();
    click("Invitar amigo");
    click("Invitar");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Correo de tu amigo"), {
      target: { value: "Fer@Example.com" },
    });
    respond(200, { success: true });
    click("Invitar");
    await screen.findByText(/Invitamos a fer@example.com/);

    click("Quitar la invitación de dani@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    respond(200, { success: true });
    click("Sí, quitar");
    await screen.findByText("Quitamos la invitación de dani@example.com.");
    expect(lastCall().body).toEqual({ invitationId: "inv" });
  });

  it("cambiar el cupo exige números y el PIN; sin sesión lleva a entrar", async () => {
    show();
    click("Cambiar cupo");
    fireEvent.change(screen.getByLabelText("Clientes"), { target: { value: "doce" } });
    click("Guardar cupo");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Clientes"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Tu PIN"), { target: { value: "482917" } });
    respond(401, { error: "session_required", message: "" });
    click("Guardar cupo");
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/panel/entrar?seccion=lista"),
    );
    expect(lastCall().body).toEqual({ clients: 12, friends: 1, pin: "482917" });
  });
});
