// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROGRAMS } from "@/content/programs";
import { getPhoneCountryOptions } from "@/lib/phone";
import { navigation } from "@/utils/navigation";

import { ApplicationFlow } from "./ApplicationFlow";

// Stripe.js carga un script de js.stripe.com: en las pruebas se sustituye por un Stripe.js falso
// que monta un formulario de mentira y deja disparar su evento "confirm".
type Handler = (event: unknown) => unknown;
const stripeJs = vi.hoisted(() => ({
  sdkOptions: [] as Array<Record<string, unknown>>,
  handlers: {} as Record<string, Handler>,
  /** Manejadores del SDK (p. ej. "change" con el total y el descuento). */
  sdkHandlers: {} as Record<string, Handler>,
  confirm: vi.fn(),
  destroyed: 0,
}));
vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(async () => ({
    initCheckoutFormSdk: (options: Record<string, unknown>) => {
      stripeJs.sdkOptions.push(options);
      return {
        on: (name: string, handler: Handler) => {
          stripeJs.sdkHandlers[name] = handler;
        },
        createForm: () => ({
          on: (name: string, handler: Handler) => {
            stripeJs.handlers[name] = handler;
          },
          mount: (container: HTMLElement) => {
            container.textContent = "Formulario de Stripe";
            stripeJs.handlers.ready?.({ elementType: "checkoutForm" });
          },
          destroy: () => {
            stripeJs.destroyed += 1;
          },
        }),
        loadActions: async () => ({
          type: "success",
          actions: { confirm: stripeJs.confirm },
        }),
      };
    },
  })),
}));

const COUNTRIES = getPhoneCountryOptions();

type Reply = { status: number; body: Record<string, unknown> };
const replies: Record<string, Reply[]> = {};
const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

function reply(url: string, status: number, body: Record<string, unknown>) {
  (replies[url] ??= []).push({ status, body });
}

beforeEach(() => {
  for (const key of Object.keys(replies)) delete replies[key];
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      const next = replies[url]?.shift();
      if (!next) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(next.body), { status: next.status });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function fillForm() {
  fireEvent.change(screen.getByLabelText("Nombre completo"), { target: { value: "Ana López" } });
  fireEvent.change(screen.getByLabelText("Correo electrónico"), {
    target: { value: "Ana@Example.com" },
  });
  fireEvent.change(screen.getByLabelText("WhatsApp"), { target: { value: "55 1234 5678" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
}

const transfer = {
  success: true,
  reference: "HM-2026-000042",
  status: "pending_payment",
  program: { slug: "hm-run", name: "HM RUN" },
  amount: "1200.00",
  currency: "MXN",
  whatsappUrl: "https://wa.me/5215512345678?text=Hola",
};

function checkoutCreated(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    clientSecret: "cs_test_1_secret_x",
    publishableKey: "pk_test_123",
    returnUrl: "http://localhost:3000/pago/exito",
    mode: "payment",
    reference: "HM-2026-000050",
    status: "pending_payment",
    outcome: "created",
    program: { slug: "hm-run", name: "HM RUN" },
    amount: "1200.00",
    currency: "MXN",
    ...overrides,
  };
}

async function reachPaymentStep() {
  reply("/api/verification/request", 200, { success: true, message: "ok" });
  reply("/api/verification/confirm", 200, { success: true });
  render(<ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />);
  fillForm();
  await screen.findByRole("heading", { name: "Verifica tu correo" });
  fireEvent.change(screen.getByLabelText("Código de verificación"), {
    target: { value: "123 456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
  await screen.findByRole("heading", { name: "Elige cómo pagar" });
}

describe("ApplicationFlow (SDD §8.1, §8.4)", () => {
  it("formulario → código → método de pago → transferencia pendiente", async () => {
    await reachPaymentStep();
    expect(calls[0]).toEqual({
      url: "/api/verification/request",
      body: { email: "Ana@Example.com" },
    });
    expect(calls[1]).toEqual({
      url: "/api/verification/confirm",
      body: { email: "Ana@Example.com", code: "123456" },
    });

    reply("/api/transfers", 201, transfer);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Transferencia pendiente" });

    // El navegador no envía correo, importe ni Price ID (SDD §9.2).
    expect(calls[2]).toEqual({
      url: "/api/transfers",
      body: {
        fullName: "Ana López",
        whatsapp: { country: "MX", number: "55 1234 5678" },
        program: "hm-run",
        privacyAccepted: true,
      },
    });
    expect(screen.getByText("HM-2026-000042")).toBeTruthy();
    const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
    expect(whatsapp.getAttribute("href")).toBe(transfer.whatsappUrl);
  });

  it("al terminar, 'Volver al inicio' limpia el formulario y sube al inicio de la página", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    await reachPaymentStep();
    reply("/api/transfers", 201, transfer);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Transferencia pendiente" });

    fireEvent.click(screen.getByRole("button", { name: "Volver al inicio" }));
    expect((screen.getByLabelText("Nombre completo") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Correo electrónico") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("con un pendiente de otro programa pregunta y reenvía la elección (DECISIONS A20)", async () => {
    await reachPaymentStep();
    reply("/api/transfers", 409, {
      success: false,
      error: "pending_contract_exists",
      message: "Encontramos un registro pendiente a tu nombre.",
      pending: {
        reference: "HM-2026-000007",
        programSlug: "hm-strength",
        programName: "HM STRENGTH",
        paymentType: "transfer",
        amount: "1500.00",
        currency: "MXN",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Tienes un registro pendiente" });
    expect(
      screen.getByText(/HM STRENGTH · Transferencia · .*1,500.* · HM-2026-000007/),
    ).toBeTruthy();

    reply("/api/transfers", 200, { ...transfer, outcome: "changed" });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar a HM RUN · Transferencia" }));
    await screen.findByRole("heading", { name: "Transferencia pendiente" });
    expect(calls.at(-1)?.body).toMatchObject({ program: "hm-run", pendingAction: "change" });
  });

  it("el paso de pago muestra el precio de cada modalidad (10 % menos con suscripción)", async () => {
    await reachPaymentStep();
    const labels = screen.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent);
    expect(labels[0]).toMatch(/Transferencia bancaria.*\$1,200.*\/ mes/);
    expect(labels[1]).toMatch(/Pago único.*\$1,200/);
    expect(labels[2]).toMatch(/Suscripción mensual.*\$1,080/);
  });

  it("el encabezado de cada paso recibe el foco", async () => {
    await reachPaymentStep();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Elige cómo pagar" }));
  });

  it("las tres formas de pago están disponibles; transferencia por defecto", async () => {
    await reachPaymentStep();
    const transferOption = screen.getByRole("radio", { name: /Transferencia bancaria/ });
    expect((transferOption as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: /Pago único/ }) as HTMLInputElement).disabled).toBe(
      false,
    );
    expect((screen.getByRole("radio", { name: /Suscripción/ }) as HTMLInputElement).disabled).toBe(
      false,
    );
  });

  it("suscripción: pide el Checkout en modo subscription y avisa que se cobra cada mes", async () => {
    await reachPaymentStep();
    reply(
      "/api/checkout",
      201,
      checkoutCreated({ mode: "subscription", amount: "1080.00", reference: "HM-2026-000051" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: /Suscripción/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Suscríbete con tarjeta" });
    await screen.findByText("Formulario de Stripe");
    expect(screen.getByText(/\$1,080 MXN \/ mes/)).toBeTruthy();
    expect(screen.getByText(/cobra el siguiente en la misma fecha cada mes/)).toBeTruthy();
    expect(calls.at(-1)).toEqual({
      url: "/api/checkout",
      body: {
        fullName: "Ana López",
        whatsapp: { country: "MX", number: "55 1234 5678" },
        program: "hm-run",
        privacyAccepted: true,
        mode: "subscription",
      },
    });
  });

  it("pago único: pide el Checkout al servidor y monta el formulario de Stripe (DECISIONS A29)", async () => {
    stripeJs.sdkOptions.length = 0;
    stripeJs.confirm
      .mockReset()
      .mockResolvedValue({ type: "error", error: { message: "Tu tarjeta fue rechazada." } });
    await reachPaymentStep();
    reply("/api/checkout", 201, checkoutCreated());
    fireEvent.click(screen.getByRole("radio", { name: /Pago único/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Paga con tarjeta" });
    await screen.findByText("Formulario de Stripe");
    expect(screen.getByText("HM-2026-000050")).toBeTruthy();
    // Tema oscuro con los colores de la marca.
    expect(stripeJs.sdkOptions.at(-1)).toMatchObject({
      clientSecret: "cs_test_1_secret_x",
      appearance: { theme: "night", variables: { colorPrimary: "#FF6A00" } },
    });

    // Al pagar se confirma con la página de "¡Gracias!"; si Stripe rechaza, se muestra el motivo.
    const event = { source: "checkout-form-pay-button", paymentMethodType: "card" };
    await act(async () => {
      await stripeJs.handlers.confirm?.(event);
    });
    expect(stripeJs.confirm).toHaveBeenCalledWith({
      formConfirmEvent: event,
      returnUrl: "http://localhost:3000/pago/exito",
    });
    expect(await screen.findByText("Tu tarjeta fue rechazada.")).toBeTruthy();

    // Solo programa y modalidad: el importe y el Price los decide el servidor (SDD §9.2).
    expect(calls.at(-1)).toEqual({
      url: "/api/checkout",
      body: {
        fullName: "Ana López",
        whatsapp: { country: "MX", number: "55 1234 5678" },
        program: "hm-run",
        privacyAccepted: true,
        mode: "payment",
      },
    });

    // Puede regresar a elegir otra forma de pago.
    fireEvent.click(screen.getByRole("button", { name: "Elegir otra forma de pago" }));
    await screen.findByRole("heading", { name: "Elige cómo pagar" });
  });

  it("con un código de descuento en el formulario muestra el descuento y el total (A34)", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 201, checkoutCreated({ mode: "subscription", amount: "1080.00" }));
    fireEvent.click(screen.getByRole("radio", { name: /Suscripción mensual/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Formulario de Stripe");
    expect(screen.queryByText(/Descuento/)).toBeNull();

    const session = (totalMinor: number, discountMinor: number) => ({
      total: {
        total: { minorUnitsAmount: totalMinor, amount: "" },
        discount: { minorUnitsAmount: discountMinor, amount: "" },
      },
      discountAmounts: [
        {
          minorUnitsAmount: discountMinor,
          amount: "",
          displayName: "Cortesía",
          promotionCode: "CORTESIA-ANA",
          recurring: { type: "forever" },
          percentOff: 100,
        },
      ],
    });
    act(() => {
      stripeJs.sdkHandlers.change?.(session(0, 108000));
    });
    expect(screen.getByText("Descuento (CORTESIA-ANA)")).toBeTruthy();
    expect(screen.getByText(/−\$1,080/)).toBeTruthy();
    expect(screen.getByText("Sin costo (cortesía)")).toBeTruthy();
    expect(screen.getByText(/El descuento aplica en cada renovación/)).toBeTruthy();
    expect(screen.getByText(/No necesitas registrar una tarjeta/)).toBeTruthy();

    // Si quita el código, vuelve al precio normal.
    act(() => {
      stripeJs.sdkHandlers.change?.({
        total: { total: { minorUnitsAmount: 108000 }, discount: { minorUnitsAmount: 0 } },
        discountAmounts: null,
      });
    });
    expect(screen.queryByText(/Descuento/)).toBeNull();
  });

  describe("cupón de $0 que dura unos meses (A54)", () => {
    const limited = {
      total: { total: { minorUnitsAmount: 0 }, discount: { minorUnitsAmount: 108000 } },
      discountAmounts: [
        { promotionCode: "DOS-MESES", recurring: { type: "repeating", durationInMonths: 2 } },
      ],
    };
    async function openForm() {
      await reachPaymentStep();
      reply("/api/checkout", 201, checkoutCreated({ mode: "subscription", amount: "1080.00" }));
      fireEvent.click(screen.getByRole("radio", { name: /Suscripción mensual/ }));
      fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
      await screen.findByText("Formulario de Stripe");
    }

    it("cambia una sola vez al formulario que pide tarjeta", async () => {
      await openForm();
      reply(
        "/api/checkout",
        200,
        checkoutCreated({
          mode: "subscription",
          amount: "1080.00",
          clientSecret: "cs_test_2_secret_y",
          cardRequired: true,
        }),
      );
      await act(async () => stripeJs.sdkHandlers.change?.(limited));
      await waitFor(() =>
        expect(stripeJs.sdkOptions.at(-1)).toMatchObject({ clientSecret: "cs_test_2_secret_y" }),
      );
      expect(calls.at(-1)?.body).toMatchObject({ mode: "subscription", couponCode: "DOS-MESES" });
      const sent = calls.length;
      await act(async () => stripeJs.sdkHandlers.change?.(limited));
      expect(calls).toHaveLength(sent);
      expect(screen.getByText(/Registra tu tarjeta para los cobros/)).toBeTruthy();
    });

    it("si no se puede, conserva el formulario y pide registrar la tarjeta después", async () => {
      await openForm();
      reply("/api/checkout", 503, { success: false, error: "payments_unavailable", message: "x" });
      await act(async () => stripeJs.sdkHandlers.change?.(limited));
      expect(screen.getByText(/registra una en «Administrar mi suscripción»/)).toBeTruthy();
      expect(screen.queryByText(/Actualizando el formulario/)).toBeNull();
    });
  });

  it("pago único: si Stripe no está disponible muestra el aviso y deja elegir otra forma", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 503, {
      success: false,
      error: "payments_unavailable",
      message: "El pago con tarjeta no está disponible en este momento.",
    });
    fireEvent.click(screen.getByRole("radio", { name: /Pago único/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/no está disponible en este momento/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Elige cómo pagar" })).toBeTruthy();
  });

  it("pago único con un pendiente por transferencia: pregunta con la modalidad elegida", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 409, {
      success: false,
      error: "pending_contract_exists",
      message: "Encontramos un registro pendiente a tu nombre.",
      pending: {
        reference: "HM-2026-000007",
        programSlug: "hm-run",
        programName: "HM RUN",
        paymentType: "transfer",
        amount: "1200.00",
        currency: "MXN",
      },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Pago único/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Tienes un registro pendiente" });
    reply(
      "/api/checkout",
      200,
      checkoutCreated({ reference: "HM-2026-000007", outcome: "changed" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Cambiar a HM RUN · Pago único/ }));
    await screen.findByRole("heading", { name: "Paga con tarjeta" });
    expect(calls.at(-1)?.body).toMatchObject({ mode: "payment", pendingAction: "change" });
  });

  it("«continuar» retoma el pendiente por transferencia aunque ahora eligió tarjeta (A20)", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 409, {
      success: false,
      error: "pending_contract_exists",
      message: "Encontramos un registro pendiente a tu nombre.",
      pending: {
        reference: "HM-2026-000007",
        programSlug: "hm-strength",
        programName: "HM STRENGTH",
        paymentType: "transfer",
        amount: "1500.00",
        currency: "MXN",
      },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Pago único/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Tienes un registro pendiente" });
    expect(screen.getByRole("button", { name: "Cambiar a HM RUN · Pago único" })).toBeTruthy();

    reply("/api/transfers", 200, {
      ...transfer,
      reference: "HM-2026-000007",
      program: { slug: "hm-strength", name: "HM STRENGTH" },
      amount: "1500.00",
      outcome: "continued",
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar con HM STRENGTH · Transferencia" }),
    );
    await screen.findByRole("heading", { name: "Transferencia pendiente" });
    expect(calls.at(-1)?.url).toBe("/api/transfers");
    expect(calls.at(-1)?.body).toMatchObject({ program: "hm-strength", pendingAction: "continue" });
    expect(screen.getByText(/HM-2026-000007/)).toBeTruthy();
  });

  it("con suscripción activa ofrece ir directo al portal, sin otro código (A33)", async () => {
    const assign = vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
    await reachPaymentStep();
    reply("/api/transfers", 409, {
      success: false,
      error: "subscription_active",
      message: "Ya tienes una suscripción activa.",
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Ya tienes una suscripción" });

    reply("/api/portal", 200, { success: true, url: "https://billing.stripe.com/p/session/x" });
    fireEvent.click(screen.getByRole("button", { name: "Administrar mi suscripción" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://billing.stripe.com/p/session/x"),
    );
    expect(calls.at(-1)).toEqual({ url: "/api/portal", body: {} });
    assign.mockRestore();
  });

  it("«continuar» retoma el pendiente de pago único aunque ahora eligió transferencia", async () => {
    await reachPaymentStep();
    reply("/api/transfers", 409, {
      success: false,
      error: "pending_contract_exists",
      message: "Encontramos un registro pendiente a tu nombre.",
      pending: {
        reference: "HM-2026-000050",
        programSlug: "hm-run",
        programName: "HM RUN",
        paymentType: "one_time",
        amount: "1200.00",
        currency: "MXN",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Tienes un registro pendiente" });

    reply("/api/checkout", 200, checkoutCreated({ outcome: "continued" }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar con HM RUN · Pago único" }));
    await screen.findByRole("heading", { name: "Paga con tarjeta" });
    expect(calls.at(-1)?.url).toBe("/api/checkout");
    expect(calls.at(-1)?.body).toMatchObject({
      program: "hm-run",
      mode: "payment",
      pendingAction: "continue",
    });
  });

  it("muestra el error del código y los intentos restantes", async () => {
    reply("/api/verification/request", 200, { success: true });
    reply("/api/verification/confirm", 400, {
      success: false,
      error: "invalid_code",
      message: "El código no es correcto. Te quedan 4 intentos.",
      remainingAttempts: 4,
    });
    render(
      <ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />,
    );
    fillForm();
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    fireEvent.change(screen.getByLabelText("Código de verificación"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
    expect(await screen.findByText("El código no es correcto. Te quedan 4 intentos.")).toBeTruthy();
  });

  it("valida el formato del código antes de enviarlo", async () => {
    reply("/api/verification/request", 200, { success: true });
    render(
      <ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />,
    );
    fillForm();
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    fireEvent.change(screen.getByLabelText("Código de verificación"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
    expect(await screen.findByText("El código tiene 6 dígitos.")).toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  it("el reenvío espera 60 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    reply("/api/verification/request", 200, { success: true });
    render(
      <ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />,
    );
    fillForm();
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    const resend = () =>
      screen.getByRole("button", { name: /Reenviar código/ }) as HTMLButtonElement;
    expect(resend().disabled).toBe(true);
    expect(resend().textContent).toMatch(/60 s/);
    for (let i = 0; i < 61; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(resend().disabled).toBe(false);
    reply("/api/verification/request", 200, { success: true });
    fireEvent.click(resend());
    expect(await screen.findByText(/Te enviamos un código nuevo/)).toBeTruthy();
    expect(calls.filter((c) => c.url === "/api/verification/request")).toHaveLength(2);
  });

  it("si la sesión venció al crear la transferencia, pide otro código", async () => {
    await reachPaymentStep();
    reply("/api/transfers", 401, { success: false, error: "verification_required", message: "" });
    reply("/api/verification/request", 200, { success: true });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    expect(screen.getByText(/Tu verificación venció/)).toBeTruthy();
  });

  it("sin conexión muestra un error y se queda en el formulario", async () => {
    render(
      <ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />,
    );
    fillForm();
    expect(await screen.findByText(/No pudimos conectar/)).toBeTruthy();
    expect(screen.getByLabelText("Nombre completo")).toBeTruthy();
  });

  it("al regresar al formulario conserva los datos", async () => {
    reply("/api/verification/request", 200, { success: true });
    render(
      <ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} preselectedProgram="hm-run" />,
    );
    fillForm();
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar mis datos" }));
    await waitFor(() =>
      expect((screen.getByLabelText("Nombre completo") as HTMLInputElement).value).toBe(
        "Ana López",
      ),
    );
    expect((screen.getByLabelText("Correo electrónico") as HTMLInputElement).value).toBe(
      "Ana@Example.com",
    );
  });
});

describe("lista de espera (Fase 17, DECISIONS A53)", () => {
  const noPlace = (waiting: object | null = null) => ({
    success: false,
    error: "no_place",
    message: "Por ahora no hay lugares.",
    waiting,
  });
  const joined = {
    success: true,
    firstName: "Ana",
    email: "ana@example.com",
    programName: "HM RUN",
    paymentType: "subscription",
    whatsappUrl: "https://wa.me/5215512345678",
  };
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  async function payWithSubscription() {
    fireEvent.click(screen.getByRole("radio", { name: /Suscripción/ }));
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
  }

  it("sin lugares: lo dice, no se une solo, y al unirse muestra su elección", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 409, noPlace());
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await payWithSubscription();
    const title = await screen.findByRole("heading", { name: "Por ahora no hay lugares" });
    // El título queda arriba, para que el botón se vea sin desplazarse.
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    expect(document.activeElement).toBe(title);
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    expect(screen.getByText("HM RUN · Suscripción mensual")).toBeTruthy();
    expect(screen.queryByText(/cobró/)).toBeNull();
    expect(calls.map((call) => call.url)).not.toContain("/api/waitlist");

    reply("/api/waitlist", 200, joined);
    press("Unirme a la lista");
    await screen.findByRole("heading", { name: "Ya estás en la lista" });
    expect(calls.at(-1)).toMatchObject({
      url: "/api/waitlist",
      body: { fullName: "Ana López", program: "hm-run", paymentType: "subscription" },
    });

    // Salir se confirma primero.
    press("Salir de la lista");
    expect(calls.at(-1)!.url).toBe("/api/waitlist");
    reply("/api/waitlist/leave", 200, { success: true });
    press("Sí, salir de la lista");
    await screen.findByRole("heading", { name: "Saliste de la lista" });
  });

  it("«Regresar» vuelve a la forma de pago elegida, sin guardar nada", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 409, noPlace());
    await payWithSubscription();
    await screen.findByRole("heading", { name: "Por ahora no hay lugares" });
    press("Regresar");
    await screen.findByRole("heading", { name: "Elige cómo pagar" });
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Suscripción/ }).checked).toBe(true);
    expect(calls.map((call) => call.url)).not.toContain("/api/waitlist");
  });

  it("quien ya esperaba con esa misma elección va directo a «Ya estás en la lista»", async () => {
    await reachPaymentStep();
    reply("/api/checkout", 409, noPlace({ programSlug: "hm-run", paymentType: "subscription" }));
    reply("/api/waitlist", 200, joined);
    await payWithSubscription();
    await screen.findByRole("heading", { name: "Ya estás en la lista" });
  });

  const offer = {
    token: "tok",
    firstName: "Ana",
    programSlug: "hm-run",
    programName: "HM RUN",
    paymentType: "subscription" as const,
    friend: false,
    until: "1 de enero a las 10:00",
  };

  it("desde su correo: código, forma de pago elegida y sin volver a mandar sus datos", async () => {
    render(<ApplicationFlow programs={PROGRAMS} countries={COUNTRIES} offer={offer} />);
    expect(calls).toHaveLength(0);
    reply("/api/waitlist/continue", 200, { success: true, email: "ana@example.com" });
    reply("/api/verification/confirm", 200, { success: true });
    press("Continuar con mi pago");
    await screen.findByRole("heading", { name: "Verifica tu correo" });
    expect(calls[0]).toEqual({ url: "/api/waitlist/continue", body: { token: "tok" } });
    fireEvent.change(screen.getByLabelText("Código de verificación"), {
      target: { value: "123456" },
    });
    press("Verificar");
    await screen.findByRole("heading", { name: "Elige cómo pagar" });
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Suscripción/ }).checked).toBe(true);
    expect(screen.queryByText("cupón que te dio Ferro")).toBeNull();
    reply("/api/checkout", 201, checkoutCreated({ mode: "subscription" }));
    await payWithSubscription();
    await waitFor(() => expect(calls.at(-1)!.url).toBe("/api/checkout"));
    expect(calls.at(-1)!.body).toEqual({
      savedData: true,
      program: "hm-run",
      mode: "subscription",
    });
  });

  it("a un amigo le explica cómo usar su cupón", () => {
    render(
      <ApplicationFlow
        programs={PROGRAMS}
        countries={COUNTRIES}
        offer={{ ...offer, friend: true }}
      />,
    );
    expect(screen.getByText("cupón que te dio Ferro")).toBeTruthy();
  });
});
