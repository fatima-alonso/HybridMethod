// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import TermsPage from "./condiciones/page";
import PrivacyPage from "./privacidad/page";

afterEach(cleanup);

describe("documentos legales (DECISIONS A22, A40)", () => {
  it("la política de privacidad muestra sus secciones y su fecha, sin marca de borrador", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tus derechos" })).toBeTruthy();
    expect(screen.getByText(/Última actualización: 30 de diciembre de 2026/)).toBeTruthy();
    expect(screen.getByText(/Puedes dejar de recibir estos recordatorios/)).toBeTruthy();
    expect(screen.queryByText(/Borrador/)).toBeNull();
  });

  it("la política de privacidad dice que el plan en PDF pasa por Resend (DECISIONS A45)", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/plan de entrenamiento en PDF por correo.*Resend/)).toBeTruthy();
  });

  it("la política de privacidad explica las cookies necesarias (DECISIONS A38)", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { name: "Cookies" })).toBeTruthy();
    expect(screen.getByText(/No usamos cookies de analítica/)).toBeTruthy();
    expect(screen.getByText(/Sesión de verificación/)).toBeTruthy();
    expect(screen.getByText(/Cookies de Stripe/)).toBeTruthy();
  });

  it("los dos documentos tienen los datos del responsable y el correo de contacto (DECISIONS A40)", () => {
    for (const Page of [PrivacyPage, TermsPage]) {
      const { container, unmount } = render(<Page />);
      const text = container.textContent ?? "";
      expect(text).not.toContain("[Pendiente");
      expect(text).toContain("Fernando Daniel González Cárdenas");
      expect(text).toContain("Carretera Nacional km 269");
      expect(text).toContain("ferro@hybrid-method.mx");
      unmount();
    }
  });

  it("las condiciones explican el mes desde el pago y el descuento de la suscripción", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { name: "Tu mes de servicio" })).toBeTruthy();
    expect(screen.getByText(/empieza el día en que se confirma tu pago/)).toBeTruthy();
    expect(screen.getByText(/10 % de descuento/)).toBeTruthy();
  });
});
