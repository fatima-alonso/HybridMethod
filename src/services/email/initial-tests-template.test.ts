import { describe, expect, it } from "vitest";

import { initialTestsEmail, type InitialTestsEmailInput } from "./templates";

/** Correo a Ferro con las pruebas iniciales (Fase 12, RF-27, DECISIONS A47). */
const input: InitialTestsEmailInput = {
  correction: false,
  customerName: "Ana <b>García</b>",
  customerEmail: "ana@example.com",
  customerWhatsapp: "+525512345678",
  programName: "HM RUN",
  submittedOn: "22 de diciembre de 2026",
  results: [
    { label: "Tiempo en 5 km", value: "25:30 min", previous: null },
    { label: "Ritmo medio en 5 km", value: "5:06 min/km", previous: null },
  ],
  comment: 'Corrí en banda\n<script>alert("x")</script>',
  customerUrl: "https://thm.example/panel/clientes/c1",
  whatsappUrl: "https://wa.me/525512345678",
};

describe("initialTestsEmail", () => {
  it("lleva resultados, comentario, ficha del panel y WhatsApp del cliente", () => {
    const { subject, html, text } = initialTestsEmail(input);
    expect(subject).toBe("Pruebas recibidas · HM RUN · Ana <b>García</b>");
    for (const content of [html, text]) {
      expect(content).toContain("25:30 min");
      expect(content).toContain("5:06 min/km");
      expect(content).toContain("Corrí en banda");
      expect(content).toContain(input.customerUrl);
      expect(content).toContain(input.whatsappUrl);
    }
  });

  it("escapa el comentario y el nombre, y conserva los saltos de línea", () => {
    const { html } = initialTestsEmail(input);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>García");
    expect(html).toContain("Corrí en banda<br>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });

  it("una corrección dice qué cambió; sin comentario no hay bloque de comentario", () => {
    const { subject, html, text } = initialTestsEmail({
      ...input,
      correction: true,
      comment: null,
      results: [{ label: "Tiempo en 5 km", value: "24:50 min", previous: "25:30 min" }],
    });
    expect(subject).toMatch(/^Pruebas corregidas/);
    expect(html).toContain("24:50 min (antes: 25:30 min)");
    expect(text).toContain("Tiempo en 5 km: 24:50 min (antes: 25:30 min)");
    expect(html).not.toContain("Comentario del cliente");
  });
});
