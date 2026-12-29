// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditCustomer } from "./EditCustomer";

const router = { refresh: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();
const ID = "3f0c2a52-6d3e-4b0a-9a53-0d6f1f0f7a11";

const respond = (status: number, body: object) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastCall = () => {
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
  return { url, body: JSON.parse(String(init.body)) as unknown };
};

beforeEach(() => {
  fetchMock.mockReset();
  router.refresh.mockReset();
  router.replace.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  render(
    <EditCustomer
      customerId={ID}
      fullName="Ana López"
      whatsapp={{ country: "MX", number: "55 1234 5678" }}
      countries={[
        { code: "MX", label: "+52 México" },
        { code: "US", label: "+1 Estados Unidos" },
      ]}
    />,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EditCustomer (Fase 15, DECISIONS A50)", () => {
  it("abre con los datos actuales, valida, y guarda nombre y WhatsApp", async () => {
    click("Editar nombre y WhatsApp");
    expect(screen.getByLabelText<HTMLInputElement>("Nombre completo").value).toBe("Ana López");
    type("Nombre completo", "");
    type("WhatsApp", "12");
    click("Guardar cambios");
    expect(screen.getByText("Escribe tu nombre completo.")).toBeTruthy();
    expect(screen.getByText("Ese número no es válido para el país elegido.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    type("Nombre completo", "Ana Ruiz");
    type("WhatsApp", "415 555 2671");
    type("País del número de WhatsApp", "US");
    respond(200, { success: true, changed: ["fullName", "whatsapp"] });
    click("Guardar cambios");
    await screen.findByText("Datos guardados.");
    expect(lastCall()).toEqual({
      url: "/api/panel/customers/update",
      body: {
        customerId: ID,
        fullName: "Ana Ruiz",
        whatsapp: { country: "US", number: "415 555 2671" },
      },
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("cancelar no envía nada", () => {
    click("Editar nombre y WhatsApp");
    click("Cancelar");
    click("Cambiar correo");
    click("Cancelar");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cambia el correo con el código y el PIN; un error deja el código y borra el PIN", async () => {
    click("Cambiar correo");
    type("Correo nuevo", " Ana@Nuevo.MX ");
    respond(200, { success: true });
    click("Enviar código");
    await screen.findByText("Enviamos un código a ana@nuevo.mx. Pídeselo al cliente.");
    expect(lastCall()).toEqual({
      url: "/api/panel/customers/email/request",
      body: { customerId: ID, email: "ana@nuevo.mx" },
    });

    type("Código que recibió el cliente", "123 456");
    type("Tu PIN", "111222");
    respond(403, { success: false, error: "invalid_pin", message: "PIN incorrecto." });
    click("Cambiar correo");
    await screen.findByText("PIN incorrecto.");
    expect(screen.getByLabelText<HTMLInputElement>("Tu PIN").value).toBe("");

    type("Tu PIN", "482917");
    respond(200, { success: true, email: "ana@nuevo.mx" });
    click("Cambiar correo");
    await screen.findByText("Correo cambiado a ana@nuevo.mx.");
    expect(lastCall()).toEqual({
      url: "/api/panel/customers/email/confirm",
      body: { customerId: ID, email: "ana@nuevo.mx", code: "123456", pin: "482917" },
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("con un código ya enviado no manda otro, pero sí pide un correo válido", () => {
    click("Cambiar correo");
    click("Ya tengo el código");
    expect(screen.queryByLabelText("Tu PIN")).toBeNull();
    type("Correo nuevo", "ana@nuevo.mx");
    click("Ya tengo el código");
    expect(screen.getByText("Escribe el código que llegó a ana@nuevo.mx.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sin sesión lleva a Entrar y de ahí a la misma ficha", async () => {
    click("Cambiar correo");
    type("Correo nuevo", "ana@nuevo.mx");
    respond(401, { success: false, error: "session_required", message: "Vuelve a entrar." });
    click("Enviar código");
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/panel/entrar?cliente=${ID}`),
    );
  });
});
