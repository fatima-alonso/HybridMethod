import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetConfigCache } from "@/lib/config";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const {
  EmailDeliveryError,
  sendPlanDeliveryEmail,
  sendTransferPendingEmail,
  sendVerificationCodeEmail,
} = await import("./email.service");

afterEach(() => {
  resetConfigCache();
  send.mockReset();
});

describe("email.service", () => {
  // El sitio real: los correos van a su destinatario.
  beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"));

  it("sin RESEND_API_KEY no llama a Resend (modo desarrollo)", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    resetConfigCache();
    const result = await sendVerificationCodeEmail({
      to: "ana@example.com",
      code: "123456",
      expiresInMinutes: 10,
    });
    expect(result).toEqual({ mode: "console" });
    expect(send).not.toHaveBeenCalled();
  });

  it("con RESEND_API_KEY envía con el remitente configurado", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubEnv("RESEND_FROM_EMAIL", "HM <hola@hm.example>");
    resetConfigCache();
    send.mockResolvedValue({ data: { id: "email_1" }, error: null });
    const result = await sendVerificationCodeEmail({
      to: "ana@example.com",
      code: "123456",
      expiresInMinutes: 10,
    });
    expect(result).toEqual({ mode: "resend", id: "email_1" });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ from: "HM <hola@hm.example>", to: "ana@example.com" }),
    );
  });

  it("Plan Delivery adjunta el PDF y va al correo del cliente (Fase 11)", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    resetConfigCache();
    send.mockResolvedValue({ data: { id: "email_2" }, error: null });
    const pdf = new TextEncoder().encode("%PDF-1.7 %%EOF");
    await sendPlanDeliveryEmail({
      to: "ana@example.com",
      customerName: "Ana",
      programName: "HM RUN",
      startsOn: "22 de diciembre de 2026",
      endsOn: "18 de enero de 2027",
      weeks: 4,
      message: null,
      fileName: "plan.pdf",
      whatsappUrl: null,
      pdf,
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ana@example.com",
        attachments: [{ filename: "plan.pdf", content: pdf, contentType: "application/pdf" }],
      }),
    );
  });

  it("Transfer Pending va al correo de Ferro", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubEnv("FERRO_NOTIFICATION_EMAIL", "ferro@hm.example");
    resetConfigCache();
    send.mockResolvedValue({ data: { id: "email_2" }, error: null });
    await sendTransferPendingEmail({
      reference: "HM-2026-000001",
      customerName: "Ana",
      customerEmail: "ana@example.com",
      customerWhatsapp: "+525512345678",
      programName: "HM RUN",
      amount: "$1,200 MXN",
      panelUrl: "https://hm.example/panel/transferencias",
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "ferro@hm.example" }));
  });

  it("si Resend rechaza el correo, lanza EmailDeliveryError", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    resetConfigCache();
    send.mockResolvedValue({ data: null, error: { name: "validation_error", message: "x" } });
    await expect(
      sendVerificationCodeEmail({ to: "ana@example.com", code: "1", expiresInMinutes: 10 }),
    ).rejects.toBeInstanceOf(EmailDeliveryError);
  });
});

describe("correos fuera de producción (DECISIONS A52)", () => {
  const code = { to: "ana@example.com", code: "123456", expiresInMinutes: 10 };

  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test_123");
    vi.stubEnv("FERRO_NOTIFICATION_EMAIL", "ferro@hm.example");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("STAGING_EMAIL_TO", "pruebas@hm.example");
    resetConfigCache();
    send.mockResolvedValue({ data: { id: "email_1" }, error: null });
  });

  it("el correo de un cliente va a STAGING_EMAIL_TO, con el destinatario original en el asunto", async () => {
    await sendVerificationCodeEmail(code);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "pruebas@hm.example",
        subject: expect.stringMatching(/^\[Prueba → ana@example\.com\] ./),
      }),
    );
  });

  it("los avisos para Ferro también se desvían", async () => {
    await sendTransferPendingEmail({
      reference: "HM-2026-000001",
      customerName: "Ana",
      customerEmail: "ana@example.com",
      customerWhatsapp: "+525512345678",
      programName: "HM RUN",
      amount: "$1,200 MXN",
      panelUrl: "https://hm.example/panel/transferencias",
    });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "pruebas@hm.example" }));
  });

  it.each(["preview", "development", ""])(
    "sin STAGING_EMAIL_TO no se envía nada (VERCEL_ENV=%j)",
    async (vercelEnv) => {
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      vi.stubEnv("STAGING_EMAIL_TO", "");
      resetConfigCache();
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      await expect(sendVerificationCodeEmail(code)).rejects.toBeInstanceOf(EmailDeliveryError);
      expect(send).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(expect.stringContaining("STAGING_EMAIL_TO"));
      expect(log).not.toHaveBeenCalledWith(expect.stringContaining("ana@example.com"));
    },
  );

  it("en producción se ignora STAGING_EMAIL_TO aunque esté definida", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    resetConfigCache();
    await sendVerificationCodeEmail(code);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ana@example.com",
        subject: expect.not.stringContaining("Prueba"),
      }),
    );
  });
});
