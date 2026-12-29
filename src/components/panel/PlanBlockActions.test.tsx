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

const pdf = () => new File(["%PDF-1.7 %%EOF"], "plan.pdf", { type: "application/pdf" });
function fillPlan(file: File = pdf()) {
  fireEvent.change(screen.getByLabelText("PDF del plan"), { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText("Mensaje para el cliente (opcional)"), {
    target: { value: "Con todo" },
  });
  fireEvent.change(screen.getByLabelText("Tu PIN"), { target: { value: "482917" } });
}

beforeEach(() => {
  refresh.mockReset();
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
        customerEmail="ana@example.com"
        latestBlockId="b1"
        planNotSent={false}
        highlighted
        range={range}
        noticeDays={3}
        previousEndsOn="2026-12-16"
      />,
    );
    click("Registrar entrega");
  }
  /** Sin la casilla solo se registra la entrega. */
  const openWithoutEmail = () => {
    open();
    fireEvent.click(screen.getByLabelText("Enviar el plan por correo"));
  };

  it("sin enviar el plan: pide la duración, calcula los días y registra", async () => {
    respond(200, { success: true });
    openWithoutEmail();
    expect(screen.queryByLabelText("Tu PIN")).toBeNull();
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
    openWithoutEmail();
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
    openWithoutEmail();
    fireEvent.click(screen.getByLabelText("3 semanas"));
    fireEvent.change(screen.getByLabelText("Fecha de entrega"), {
      target: { value: "2026-12-15" },
    });
    click("Guardar entrega");
    expect(screen.getByText(/Elige una fecha entre el 1 de diciembre/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("con un plan en curso ofrece adelantar el siguiente, con el mismo formulario", () => {
  render(
    <RegisterDelivery
      customerId="c1"
      customerEmail="ana@example.com"
      latestBlockId="b1"
      planNotSent={false}
      highlighted={false}
      early
      range={range}
      noticeDays={3}
      previousEndsOn="2026-12-16"
    />,
  );
  expect(screen.queryByRole("button", { name: "Registrar entrega" })).toBeNull();
  click("Adelantar siguiente plan");
  expect(screen.getByLabelText("Fecha de entrega")).toBeTruthy();
});

describe("RegisterDelivery con el plan por correo (Fase 11)", () => {
  const form = (planNotSent = false) => (
    <RegisterDelivery
      customerId="c1"
      customerEmail="ana@example.com"
      latestBlockId={null}
      planNotSent={planNotSent}
      highlighted
      range={range}
      noticeDays={3}
      previousEndsOn={null}
    />
  );
  function open() {
    const view = render(form());
    click("Registrar entrega");
    fireEvent.click(screen.getByLabelText("4 semanas"));
    return view;
  }

  it("la casilla viene marcada: exige el PDF y el PIN antes de enviar", () => {
    open();
    expect(screen.getByLabelText<HTMLInputElement>("Enviar el plan por correo").checked).toBe(true);
    expect(screen.getByText("Se enviará a ana@example.com.")).toBeTruthy();
    click("Guardar y enviar plan");
    expect(screen.getByText("Elige el PDF del plan.")).toBeTruthy();
    expect(screen.getByText("Escribe tu PIN.")).toBeTruthy();

    const big = pdf();
    Object.defineProperty(big, "size", { value: 4 * 1024 * 1024 + 1 });
    fillPlan(big);
    click("Guardar y enviar plan");
    expect(screen.getByText(/pesa más de 4 MB/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("manda los datos y el PDF, y confirma a qué correo salió", async () => {
    respond(200, { success: true, emailed: true });
    open();
    fillPlan();
    click("Guardar y enviar plan");
    await screen.findByText("Entrega registrada. El plan se envió a ana@example.com.");
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("/api/panel/deliveries/email");
    expect(init.headers).toEqual({ "X-HM-Panel": "1" });
    const form = init.body as FormData;
    expect((form.get("file") as File).name).toBe("plan.pdf");
    expect(JSON.parse(form.get("data") as string)).toEqual({
      customerId: "c1",
      latestBlockId: null,
      deliveredOn: "2026-12-14",
      weeks: 4,
      message: "Con todo",
      pin: "482917",
    });
  });

  it("si el correo falla avisa que se registró pero no se envió, hasta que un reenvío salga", async () => {
    respond(200, { success: true, emailed: false });
    const { rerender } = open();
    fillPlan();
    click("Guardar y enviar plan");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // La ficha se vuelve a cargar con el envío fallido y, después, con el que sí salió.
    rerender(form(true));
    await screen.findByText(/Entrega registrada, pero el correo no salió/);
    rerender(form(false));
    expect(screen.queryByText(/el correo no salió/)).toBeNull();
  });

  it("con el PIN incorrecto borra el PIN y conserva el PDF y el mensaje", async () => {
    respond(403, { success: false, error: "invalid_pin", message: "PIN incorrecto." });
    open();
    fillPlan();
    click("Guardar y enviar plan");
    await screen.findByText("PIN incorrecto.");
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Tu PIN").value).toBe(""));
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Mensaje para el cliente (opcional)").value,
    ).toBe("Con todo");
    fireEvent.change(screen.getByLabelText("Tu PIN"), { target: { value: "482917" } });
    click("Guardar y enviar plan");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});

describe("enviar el plan de la última entrega (Fase 11)", () => {
  const block = (props: { planSent: boolean; planNotSent: boolean; weeks?: number | null }) =>
    render(
      <LatestBlockActions
        blockId="b1"
        deliveredOn="2026-12-07"
        weeks={4}
        customerEmail="ana@example.com"
        range={range}
        noticeDays={3}
        previousEndsOn={null}
        {...props}
      />,
    );

  it("el botón depende de si ya se envió, falló o falta la duración", () => {
    block({ planSent: false, planNotSent: false });
    expect(screen.getByRole("button", { name: "Enviar plan por correo" })).toBeTruthy();
    cleanup();
    block({ planSent: true, planNotSent: false });
    expect(screen.getByRole("button", { name: "Reenviar plan" })).toBeTruthy();
    cleanup();
    block({ planSent: false, planNotSent: true });
    expect(screen.getByRole("button", { name: "Intentar de nuevo" })).toBeTruthy();
    cleanup();
    block({ planSent: false, planNotSent: false, weeks: null });
    expect(screen.queryByRole("button", { name: /plan por correo/ })).toBeNull();
  });

  it("si vuelve a fallar deja el formulario listo; cuando sale, lo confirma", async () => {
    respond(502, { success: false, error: "email_failed", message: "El correo no salió." });
    block({ planSent: false, planNotSent: true });
    click("Intentar de nuevo");
    fillPlan();
    click("Enviar plan");
    await screen.findByText("El correo no salió.");
    expect(refresh).toHaveBeenCalled();

    respond(200, { success: true, emailed: true });
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Tu PIN").value).toBe(""));
    fireEvent.change(screen.getByLabelText("Tu PIN"), { target: { value: "482917" } });
    click("Enviar plan");
    await screen.findByText("El plan se envió a ana@example.com.");
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/panel/deliveries/resend");
  });

  it("al corregir una entrega ya enviada recuerda que el correo tiene los datos anteriores", async () => {
    respond(200, { success: true });
    block({ planSent: true, planNotSent: false });
    click("Corregir entrega");
    click("Guardar corrección");
    await screen.findByText(/reenvía el plan si hace falta/);
  });
});

describe("LatestBlockActions", () => {
  beforeEach(() => {
    render(
      <LatestBlockActions
        blockId="b1"
        deliveredOn="2026-12-07"
        weeks={8}
        customerEmail="ana@example.com"
        planSent={false}
        planNotSent={false}
        range={range}
        noticeDays={3}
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
