import { describe, expect, it } from "vitest";

import { friendInvitationEmail, placeOfferEmail, renewalReminderEmail } from "./templates";

const offer = {
  firstName: "Ana",
  programName: "HM RUN",
  paymentType: "suscripción mensual",
  friend: false,
  expiresAt: "1 de enero a las 10:00",
  continueUrl: "https://thm.example/lugar/abc",
  declineUrl: "https://thm.example/lugar/abc/salir",
  whatsappUrl: "https://wa.me/525500000000",
};

describe("correos de la lista de espera (Fase 17, DECISIONS A53)", () => {
  it("el aviso dice hasta cuándo, qué eligió, y lleva a continuar o a dejar el lugar", () => {
    const { subject, html, text } = placeOfferEmail(offer);
    expect(subject).toContain("HM RUN");
    for (const body of [html, text]) {
      expect(body).toContain("Tu lugar está apartado hasta el 1 de enero a las 10:00.");
      expect(body).toContain("suscripción mensual");
      expect(body).toContain(offer.continueUrl);
      expect(body).toContain(offer.declineUrl);
      expect(body).not.toContain("cupón");
    }
  });

  it("a los amigos les explica cómo pagar $0 sin escribir el código", () => {
    const invitation = friendInvitationEmail({
      email: "ana@example.com",
      signUpUrl: "https://thm.example/#inscripcion",
      whatsappUrl: null,
    });
    expect(invitation.text).toContain("Inscríbete con este mismo correo, ana@example.com");
    for (const { html, text } of [placeOfferEmail({ ...offer, friend: true }), invitation]) {
      for (const body of [html, text]) {
        expect(body).toContain("cupón que te dio Ferro");
        expect(body).toContain("$0");
      }
    }
  });

  it("escapa los datos del cliente", () => {
    expect(placeOfferEmail({ ...offer, firstName: "<b>Ana" }).html).not.toContain("<b>Ana");
  });

  it("el último recordatorio dice hasta cuándo se guarda su lugar solo si todavía se guarda", () => {
    const reminder = {
      kind: "after_7_days" as const,
      firstName: "Ana",
      programName: "HM RUN",
      endsOn: "28 de enero de 2027",
      renewUrl: "https://thm.example/",
      whatsappUrl: null,
      optOutUrl: "https://thm.example/recordatorios/abc",
    };
    const day = "4 de febrero de 2027";
    expect(renewalReminderEmail({ ...reminder, placeHeldUntil: day }).text).toContain(day);
    expect(renewalReminderEmail(reminder).text).not.toContain(day);
  });
});
