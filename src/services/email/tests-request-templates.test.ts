import { describe, expect, it } from "vitest";

import { testsRequestEmail, welcomeEmail, type TestsInvite } from "./templates";

const tests: TestsInvite = {
  url: "https://thm.example/pruebas/abc",
  expiresOn: "21 de enero de 2027",
  hasGuide: true,
};
const welcome = {
  customerName: "Ana <b>",
  programName: "HM RUN",
  serviceStart: "22 de diciembre de 2026",
  serviceEnd: "22 de enero de 2027",
  whatsappUrl: "https://wa.me/525500000000",
};

describe("correos que piden las pruebas iniciales (Fase 13, DECISIONS A48)", () => {
  it("la bienvenida trae los pasos, la guía y el botón solo si se piden", () => {
    const { html, text } = welcomeEmail({ ...welcome, tests });
    for (const body of [html, text]) {
      expect(body).toContain("Tus siguientes pasos");
      expect(body).toContain("guía en PDF adjunta");
      expect(body).toContain(tests.url);
      expect(body).toContain("21 de enero de 2027");
      expect(body).toContain(
        "Ferro te entregará tu plan en 3 a 5 días hábiles a partir de que envíes los resultados",
      );
    }
    expect(html).toContain("Ana &lt;b&gt;");
    const without = welcomeEmail({ ...welcome, tests: null });
    expect(without.html + without.text).not.toMatch(/pruebas|guía/i);
    expect(without.text).toContain("a partir de la confirmación de tu pago.");
  });

  it("sin el archivo de la guía no la menciona", () => {
    const email = welcomeEmail({ ...welcome, tests: { ...tests, hasGuide: false } });
    expect(email.html + email.text).not.toMatch(/guía|adjunta/i);
    expect(email.text).toContain(tests.url);
  });

  it("cambio de programa, recordatorio y reenvío dicen por qué llegan", () => {
    const email = (kind: "program_change" | "reminder" | "request") =>
      testsRequestEmail({ kind, customerName: "Ana <b>", programName: "HM RUN", tests });
    expect(email("program_change").text).toContain("Hola Ana <b>, ya estás en HM RUN.");
    expect(email("reminder").subject).toContain("Recuerda registrar tus pruebas de HM RUN");
    expect(email("request").text).toContain("Ferro necesita los resultados");
    expect(email("request").html).toContain("Ana &lt;b&gt;");
    expect(email("request").html).toContain(tests.url);
    for (const kind of ["program_change", "reminder", "request"] as const) {
      expect(email(kind).text).toContain("a partir de que envíes los resultados de tus pruebas.");
      expect(email(kind).html).toContain("a partir de que envíes los resultados de tus pruebas.");
    }
  });
});
