import { describe, expect, it } from "vitest";

import { renewalReminderEmail, type RenewalReminderEmailInput } from "./templates";

const input: Omit<RenewalReminderEmailInput, "kind"> = {
  firstName: "Ana",
  programName: "HM RUN",
  endsOn: "28 de enero de 2027",
  renewUrl: "https://thm.example/?programa=hm-run#inscripcion",
  whatsappUrl: "https://wa.me/525500000000",
  optOutUrl: "https://thm.example/recordatorios/abc",
};
const email = (kind: RenewalReminderEmailInput["kind"], extra: Partial<typeof input> = {}) =>
  renewalReminderEmail({ kind, ...input, ...extra });

describe("recordatorios de renovación (Fase 16, DECISIONS A51)", () => {
  it("cada uno lleva su asunto", () => {
    expect(email("before_end").subject).toBe("Tu mes de HM RUN termina el 28 de enero de 2027");
    expect(email("after_3_days").subject).toBe("Tu mes de HM RUN terminó");
    expect(email("after_7_days").subject).toBe("¿Retomamos tu entrenamiento, Ana?");
  });

  it("el de antes no lleva botón de renovar, porque no se paga por adelantado (A28)", () => {
    const { html, text } = email("before_end");
    for (const body of [html, text]) {
      expect(body).not.toContain("Renovar mi mes");
      expect(body).not.toContain("programa=hm-run");
      expect(body).toContain("A partir de ese día puedes pagar el siguiente");
    }
    expect(html).toContain("<strong>HM RUN</strong>");
    expect(html).toContain("<strong>28 de enero de 2027</strong>");
  });

  it("los de después llevan a renovar, y el último dice que es el último", () => {
    for (const kind of ["after_3_days", "after_7_days"] as const) {
      const { html, text } = email(kind);
      for (const body of [html, text]) {
        expect(body).toContain("Renovar mi mes");
        expect(body).toContain(input.renewUrl);
      }
    }
    expect(email("after_3_days").text).toContain("tu nuevo mes empieza el día en que se confirma");
    expect(email("after_7_days").text).toContain("Es el último recordatorio");
  });

  it("los tres llevan a Ferro y a la página de baja; sin WhatsApp configurado, sin ese botón", () => {
    for (const kind of ["before_end", "after_3_days", "after_7_days"] as const) {
      const { html, text } = email(kind);
      for (const body of [html, text]) {
        expect(body).toContain("Escribirle a Ferro");
        expect(body).toContain(input.whatsappUrl);
        expect(body).toContain("Dejar de recibir estos recordatorios");
        expect(body).toContain(input.optOutUrl);
      }
      const without = email(kind, { whatsappUrl: null });
      expect(without.html + without.text).not.toContain("Escribirle a Ferro");
    }
  });

  it("escapa el nombre del cliente", () => {
    for (const kind of ["before_end", "after_3_days", "after_7_days"] as const) {
      const { html } = email(kind, { firstName: "<b>Ana" });
      expect(html).toContain("&lt;b&gt;Ana");
      expect(html).not.toContain("<b>Ana");
    }
  });
});
