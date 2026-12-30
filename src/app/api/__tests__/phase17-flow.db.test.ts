import { NextRequest } from "next/server";
import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { PaymentType } from "@/generated/prisma/client";
import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { createVerificationSessionToken } from "@/lib/verification-session";
import { runDailyJobs } from "@/services/cron.service";
import { EmailDeliveryError } from "@/services/email.service";
import type {
  FriendInvitationEmailInput,
  PlaceOfferEmailInput,
  RenewalReminderEmailInput,
} from "@/services/email/templates";
import { NoPlaceError } from "@/services/errors";
import { getPanelWaitlist } from "@/services/panel-waitlist.service";
import { confirmTransferFromPanel } from "@/services/panel-transfers.service";
import { readPlaces } from "@/services/places.service";
import { syncProgramCatalog } from "@/services/program.service";
import { sendRenewalReminders } from "@/services/renewal-reminder.service";
import { createSession } from "@/services/session.service";
import { syncStripeCatalog } from "@/services/stripe-catalog.service";
import { requestTransfer } from "@/services/transfer.service";
import { advanceWaitlist, getOfferView, joinWaitlist } from "@/services/waitlist.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";
import { FakeStripe } from "@/test/fake-stripe";

/**
 * Fase 17 (RF-30, DECISIONS B27, A53): cupo, lista de espera, turnos de 48 horas, amigos y la sección del
 * panel. Los cupos de las pruebas son pequeños (1 y 1) salvo que se diga otra cosa.
 */

let fake = new FakeStripe();
vi.mock("@/lib/stripe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stripe")>()),
  getStripe: () => fake.asStripe(),
}));

type OfferMail = PlaceOfferEmailInput & { to: string };
const offerMail = vi.fn();
const inviteMail = vi.fn();
const codeMail = vi.fn();
const reminderMail = vi.fn();
const ok = vi.hoisted(() => () => Promise.resolve({ mode: "console" }));
vi.mock("@/services/email.service", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/services/email.service")>();
  const silent = Object.fromEntries(
    Object.keys(original)
      .filter((name) => /^send\w+Email$/.test(name))
      .map((name) => [name, ok]),
  );
  return {
    ...original,
    ...silent,
    sendPlaceOfferEmail: (input: unknown) => offerMail(input),
    sendFriendInvitationEmail: (input: unknown) => inviteMail(input),
    sendVerificationCodeEmail: (input: unknown) => codeMail(input),
    sendRenewalReminderEmail: (input: unknown) => reminderMail(input),
  };
});

const routes = {
  checkout: await import("../checkout/route"),
  transfers: await import("../transfers/route"),
  join: await import("../waitlist/route"),
  leave: await import("../waitlist/leave/route"),
  continue: await import("../waitlist/continue/route"),
  decline: await import("../waitlist/decline/route"),
  admit: await import("../panel/waitlist/admit/route"),
  invite: await import("../panel/waitlist/invite/route"),
  uninvite: await import("../panel/waitlist/uninvite/route"),
  quota: await import("../panel/waitlist/quota/route"),
};
const webhookRoute = await import("../webhooks/stripe/route");

const PIN = "482917";
const WEBHOOK_SECRET = "whsec_test_secret_for_phase17";
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** 28 de diciembre de 2026, 10:00 en Ciudad de México: el mes termina el 28 de enero de 2027. */
const PAID_AT = new Date("2026-12-28T16:00:00Z");
const at = (iso: string) => new Date(iso);

describe.skipIf(!testDatabaseUrl)("Fase 17 (cupo y lista de espera) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let pinHash: string;
  let panelCookie: string;
  let seq = 0;

  beforeAll(async () => {
    pinHash = await hashApprovalPin(PIN, 4);
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = "sk_test_phase17";
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_phase17";
    process.env.FERRO_APPROVAL_PIN_HASH = pinHash;
    process.env.FERRO_WHATSAPP_NUMBER = "5215500000000";
    resetConfigCache();
  });
  beforeEach(async () => {
    for (const mock of [offerMail, inviteMail, codeMail, reminderMail]) {
      mock.mockReset().mockResolvedValue({ mode: "console" });
    }
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
    fake = new FakeStripe();
    await syncStripeCatalog(fake.asStripe(), prisma);
    await setQuota(1, 1);
    panelCookie = (await createSession({ subject: "panel:ferro", ttlMs: HOUR }, {}, prisma)).token;
  });
  afterAll(async () => {
    for (const name of [
      "DATABASE_URL",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_SECRET_KEY",
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "FERRO_APPROVAL_PIN_HASH",
      "FERRO_WHATSAPP_NUMBER",
    ]) {
      delete process.env[name];
    }
    resetConfigCache();
    await prisma.$disconnect();
  });

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  async function setQuota(clients: number, friends: number) {
    await prisma.placeQuota.upsert({
      where: { id: 1 },
      create: { id: 1, clients, friends },
      update: { clients, friends },
    });
  }
  const emailOf = (name: string) => `${name}@example.com`;
  const person = (name: string) => ({
    verifiedEmail: emailOf(name),
    fullName: `${name[0]!.toUpperCase()}${name.slice(1)} López`,
    whatsapp: "+525512345678",
    programSlug: "hm-run",
  });
  const transfer = (name: string, now = new Date()) =>
    requestTransfer(person(name), {}, prisma, now);
  const join = (name: string, now = new Date(), paymentType: PaymentType = "subscription") =>
    joinWaitlist({ ...person(name), paymentType }, {}, prisma, now);

  /** Un cliente con un mes pagado por transferencia. */
  async function paid(name: string, now = new Date()) {
    const { contract, program } = await transfer(name, now);
    await confirmTransferFromPanel(
      {
        contractId: contract.id,
        programSlug: program.slug,
        amount: contract.amount.toFixed(2),
        pin: PIN,
      },
      {},
      prisma,
      now,
      pinHash,
    );
    return contract;
  }

  type Reply = { status: number; body: Record<string, unknown> };
  async function post(
    route: keyof typeof routes,
    body: object,
    options: { as?: string; panel?: string | null } = {},
  ): Promise<Reply> {
    const headers = new Headers({
      "content-type": "application/json",
      "x-forwarded-for": `10.17.${Math.floor(++seq / 250)}.${seq % 250}`,
    });
    const cookies = [];
    if (options.as) {
      cookies.push(`hm_verification=${createVerificationSessionToken(emailOf(options.as)).token}`);
    }
    if (options.panel !== null) cookies.push(`hm_panel=${options.panel ?? panelCookie}`);
    headers.set("cookie", cookies.join("; "));
    const response = await routes[route].POST(
      new NextRequest(`http://localhost:3000/api/${route}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: await response.json() };
  }
  const form = (name: string, extra: object = {}) => ({
    fullName: person(name).fullName,
    whatsapp: { country: "MX", number: "55 1234 5678" },
    program: "hm-run",
    privacyAccepted: true,
    ...extra,
  });

  async function webhook(type: string, object: unknown) {
    const payload = JSON.stringify({
      id: `evt_test17_${++seq}`,
      object: "event",
      type,
      api_version: Stripe.API_VERSION,
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      data: { object },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    const response = await webhookRoute.POST(
      new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": signature },
        body: payload,
      }),
    );
    expect(await response.json()).toMatchObject({ status: "processed" });
  }

  /** Abre el pago con tarjeta y devuelve su contrato y su sesión de Stripe. */
  async function openCard(name: string, mode: "payment" | "subscription", body?: object) {
    const response = await post("checkout", body ?? form(name, { mode }), { as: name });
    expect(response.status).toBe(201);
    const contract = await prisma.contract.findUniqueOrThrow({
      where: { reference: response.body.reference as string },
    });
    return { contract, sessionId: contract.stripeCheckoutSessionId! };
  }
  /** Paga la suscripción, con el cupón de amigo (100 %) si se pide. */
  async function subscribe(name: string, options: { courtesy?: boolean; body?: object } = {}) {
    const { contract, sessionId } = await openCard(name, "subscription", options.body);
    if (options.courtesy) {
      const promo = fake.addPromotionCode({
        code: `CORTESIA-${++seq}`,
        percentOff: 100,
        duration: "forever",
      });
      fake.applyPromotionCode(sessionId, promo.id);
    }
    const started = fake.startSubscription(sessionId);
    await webhook("checkout.session.completed", started.session);
    await webhook("customer.subscription.created", started.subscription);
    await webhook("invoice.paid", started.invoice);
    return { contract, subscriptionId: started.subscription.id };
  }

  const places = async (now = new Date()) => {
    const { list, used } = await readPlaces(prisma, now);
    return { used, states: list.map(({ name, kind, state }) => [name.split(" ")[0], kind, state]) };
  };
  const entryOf = (name: string) =>
    prisma.waitlistEntry.findFirstOrThrow({
      where: { customer: { email: emailOf(name) } },
      orderBy: { createdAt: "desc" },
    });
  const offer = (index = -1) => offerMail.mock.calls.at(index)![0] as OfferMail;
  const offeredTo = () => offerMail.mock.calls.map(([input]) => (input as OfferMail).to);
  const tokenOf = (input: OfferMail) => input.continueUrl.split("/lugar/")[1]!;

  // ─── Cupo ─────────────────────────────────────────────────────────────────

  describe("el cupo", () => {
    it("lleno: no se guarda nada ni se abre un pago, y lo dice con 409", async () => {
      await paid("ana");
      for (const [route, body] of [
        ["transfers", form("beto")],
        ["checkout", form("beto", { mode: "payment" })],
        ["checkout", form("beto", { mode: "subscription" })],
      ] as const) {
        expect(await post(route, body, { as: "beto" })).toMatchObject({
          status: 409,
          body: { error: "no_place", waiting: null },
        });
      }
      expect(await prisma.customer.count()).toBe(1);
      expect(await prisma.contract.count()).toBe(1);
      expect(fake.sessions.size).toBe(0);
    });

    it("el último lugar es de uno solo aunque dos lo pidan a la vez", async () => {
      await setQuota(3, 0);
      const names = ["ana", "beto", "caro", "dani", "eva", "fer"];
      const results = await Promise.allSettled(names.map((name) => transfer(name)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
      for (const result of results) {
        if (result.status === "rejected") expect(result.reason).toBeInstanceOf(NoPlaceError);
      }
      expect((await places()).used.clients).toBe(3);
    });

    it("una transferencia por confirmar ocupa un lugar y lo suelta al vencer", async () => {
      await transfer("ana", PAID_AT);
      expect(await places(PAID_AT)).toEqual({
        used: { clients: 1, friends: 0 },
        states: [["Ana", "client", "transfer"]],
      });
      await expect(transfer("beto", PAID_AT)).rejects.toBeInstanceOf(NoPlaceError);
      await transfer("beto", new Date(PAID_AT.getTime() + 7 * DAY + HOUR));
    });

    it("un pago con tarjeta abierto aparta el lugar mientras dura; pagar tarde siempre cuenta", async () => {
      const { contract, sessionId } = await openCard("ana", "payment");
      expect((await places()).states).toEqual([["Ana", "client", "paying"]]);
      expect((await post("transfers", form("beto"), { as: "beto" })).status).toBe(409);
      expect((await places(new Date(Date.now() + 40 * 60_000))).states).toEqual([]);

      await prisma.contract.update({
        where: { id: contract.id },
        data: { placeReservedUntil: null },
      });
      expect((await post("transfers", form("beto"), { as: "beto" })).status).toBe(201);
      await webhook("checkout.session.completed", fake.completeSession(sessionId));
      expect((await places()).used.clients).toBe(2);
    });

    it("quien ya tiene un lugar renueva con el cupo lleno, sin pasar por la lista", async () => {
      await paid("ana", PAID_AT);
      const later = at("2027-02-03T18:00:00Z");
      await expect(join("ana", later)).rejects.toMatchObject({ name: "AlreadyHasPlaceError" });
      await transfer("ana", later);
      expect((await places(later)).used.clients).toBe(1);
    });

    it("guarda el lugar de quien no renueva hasta el final del día 7 y lo suelta el día 8", async () => {
      await paid("ana", PAID_AT);
      await join("beto", at("2027-01-05T16:00:00Z"));
      // 4 de febrero, 23:59 en Ciudad de México.
      const day7 = at("2027-02-05T05:59:00Z");
      expect((await places(day7)).states).toEqual([["Ana", "client", "renewing"]]);
      expect(await advanceWaitlist(prisma, day7)).toBe(0);
      const day8 = at("2027-02-05T06:00:00Z");
      expect((await places(day8)).states).toEqual([]);
      expect((await runDailyJobs(prisma, at("2027-02-05T14:05:00Z"))).placesOffered).toBe(1);
      expect(offeredTo()).toEqual([emailOf("beto")]);
      expect((await runDailyJobs(prisma, at("2027-02-05T14:05:00Z"))).placesOffered).toBe(0);
    });

    it("el recordatorio del día 7 dice que su lugar sigue hoy, y no lo promete si ya se liberó", async () => {
      await paid("ana", PAID_AT);
      await sendRenewalReminders(prisma, at("2027-02-04T14:05:00Z"));
      const sent = reminderMail.mock.lastCall![0] as RenewalReminderEmailInput;
      expect(sent.kind).toBe("after_7_days");
      expect(sent.placeHeldUntil).toBe("4 de febrero de 2027");

      await prisma.renewalReminder.deleteMany();
      await sendRenewalReminders(prisma, at("2027-02-05T14:05:00Z"));
      const late = reminderMail.mock.lastCall![0] as RenewalReminderEmailInput;
      expect(late.kind).toBe("after_7_days");
      expect(late.placeHeldUntil ?? null).toBeNull();
    });

    it("una suscripción cancelada por el cliente suelta su lugar al terminar; una sin cobro, a los 7 días", async () => {
      await setQuota(2, 0);
      const cancelled = await subscribe("ana");
      const unpaid = await subscribe("beto");
      fake.scheduleCancellation(cancelled.subscriptionId);
      await webhook(
        "customer.subscription.deleted",
        fake.cancelSubscription(cancelled.subscriptionId, "cancellation_requested"),
      );
      const invoice = fake.nextInvoice(unpaid.subscriptionId);
      for (let i = 0; i < 3; i += 1) {
        await webhook("invoice.payment_failed", fake.failInvoice(invoice.id));
      }
      await webhook(
        "customer.subscription.deleted",
        fake.cancelSubscription(unpaid.subscriptionId, "payment_failed"),
      );
      const end = (await prisma.contract.findUniqueOrThrow({ where: { id: unpaid.contract.id } }))
        .serviceEndDate!;
      expect((await places(new Date(end.getTime() + 2 * DAY))).states).toEqual([
        ["Beto", "client", "renewing"],
      ]);
      expect((await places(new Date(end.getTime() + 9 * DAY))).states).toEqual([]);
    });
  });

  // ─── Lista ────────────────────────────────────────────────────────────────

  describe("la lista", () => {
    it("exige el correo verificado, guarda la elección y no crea ninguna contratación", async () => {
      await paid("ana");
      const body = form("beto", { paymentType: "subscription" });
      expect(await post("join", body)).toMatchObject({
        status: 401,
        body: { error: "verification_required" },
      });
      expect(await post("join", body, { as: "beto" })).toMatchObject({
        status: 200,
        body: {
          firstName: "Beto",
          email: emailOf("beto"),
          programName: "HM RUN",
          paymentType: "subscription",
          whatsappUrl: expect.stringContaining("https://wa.me/5215500000000"),
        },
      });
      expect(await prisma.contract.count()).toBe(1);
      expect(offerMail).not.toHaveBeenCalled();
      // Al volver a intentarlo, el servidor le dice qué eligió.
      expect(await post("transfers", form("beto"), { as: "beto" })).toMatchObject({
        status: 409,
        body: { waiting: { programSlug: "hm-run", paymentType: "subscription" } },
      });
    });

    it("unirse otra vez cambia la elección y conserva el lugar en la fila", async () => {
      await paid("ana");
      const first = await join("beto");
      await join("caro");
      const again = await join("beto", new Date(), "transfer");
      expect(again.entry).toMatchObject({ id: first.entry.id, paymentType: "transfer" });
      expect((await getPanelWaitlist(prisma)).rows.map((row) => row.name)).toEqual([
        "Beto López",
        "Caro López",
      ]);
    });

    it("quien llega cuando se libera un lugar no se adelanta a la lista", async () => {
      await paid("ana", PAID_AT);
      await join("beto", PAID_AT);
      const later = at("2027-02-10T16:00:00Z");
      await expect(transfer("caro", later)).rejects.toBeInstanceOf(NoPlaceError);
      expect(offeredTo()).toEqual([emailOf("beto")]);
      expect((await places(later)).states).toEqual([["Beto", "client", "offered"]]);
    });

    it("un turno que vence pasa a la siguiente persona, y la anterior sale de la lista", async () => {
      await paid("ana", PAID_AT);
      await join("beto", PAID_AT);
      await join("caro", new Date(PAID_AT.getTime() + 1000));
      const start = at("2027-02-10T16:00:00Z");
      expect(await advanceWaitlist(prisma, start)).toBe(1);
      const token = tokenOf(offer());
      expect(await advanceWaitlist(prisma, new Date(start.getTime() + 48 * HOUR - 1))).toBe(0);
      expect(
        await getOfferView(token, prisma, new Date(start.getTime() + 48 * HOUR - 1)),
      ).toMatchObject({ firstName: "Beto", friend: false });
      const expired = new Date(start.getTime() + 48 * HOUR);
      expect(await getOfferView(token, prisma, expired)).toBeNull();
      expect(await advanceWaitlist(prisma, expired)).toBe(1);
      expect(offeredTo()).toEqual([emailOf("beto"), emailOf("caro")]);
      expect((await entryOf("beto")).status).toBe("expired");
      // Si se inscribe otra vez, va al final.
      await join("beto", expired);
      expect((await getPanelWaitlist(prisma, expired)).rows.map((row) => row.name)).toEqual([
        "Caro López",
        "Beto López",
      ]);
    });

    it("si el correo se rechaza, sigue en la lista y se intenta con la siguiente persona", async () => {
      await paid("ana", PAID_AT);
      await join("beto", PAID_AT);
      await join("caro", new Date(PAID_AT.getTime() + 1000));
      offerMail.mockRejectedValueOnce(new EmailDeliveryError("rechazado"));
      const later = at("2027-02-10T16:00:00Z");
      expect(await advanceWaitlist(prisma, later)).toBe(1);
      expect((await entryOf("beto")).status).toBe("waiting");
      expect((await entryOf("caro")).status).toBe("offered");
    });

    it("salir de la lista funciona con la sesión y repetirlo no cambia nada", async () => {
      await paid("ana");
      await join("beto");
      expect((await post("leave", {})).status).toBe(401);
      expect((await post("leave", {}, { as: "beto" })).status).toBe(200);
      expect((await entryOf("beto")).status).toBe("left");
      expect((await post("leave", {}, { as: "beto" })).status).toBe(200);
      expect((await getPanelWaitlist(prisma)).rows).toEqual([]);
    });
  });

  // ─── El enlace del correo ─────────────────────────────────────────────────

  describe("el correo «Ya hay un lugar para ti»", () => {
    /** Beto y Caro esperan; el lugar que se liberó es de Beto. */
    async function offered() {
      const { contract } = await transfer("ana");
      await join("beto");
      await join("caro");
      await prisma.contract.update({
        where: { id: contract.id },
        data: { status: "expired" },
      });
      await advanceWaitlist(prisma);
      expect(offeredTo()).toEqual([emailOf("beto")]);
      return tokenOf(offer());
    }

    it("abrir el enlace no cambia nada; continuar manda el código y no llena sus datos otra vez", async () => {
      const token = await offered();
      const view = await getOfferView(token, prisma);
      expect(view).toMatchObject({ programSlug: "hm-run", paymentType: "subscription" });
      expect(JSON.stringify(view)).not.toContain("@");
      expect((await entryOf("beto")).status).toBe("offered");
      expect((await entryOf("beto")).tokenHash).not.toBe(token);

      expect(await post("continue", { token })).toMatchObject({
        status: 200,
        body: { email: emailOf("beto") },
      });
      expect(codeMail.mock.lastCall![0]).toMatchObject({ to: emailOf("beto") });
      // Sin la sesión de verificación no hay contratación.
      const body = { savedData: true, program: "hm-run" };
      expect((await post("transfers", body)).status).toBe(401);
      expect((await post("transfers", body, { as: "beto" })).status).toBe(201);
      expect((await entryOf("beto")).status).toBe("joined");
      expect((await places()).states).toEqual([["Beto", "client", "transfer"]]);
      expect(await getOfferView(token, prisma)).toBeNull();
    });

    it("al pagar con tarjeta conserva su lugar hasta pagar y entonces sale de la lista", async () => {
      await offered();
      const body = { savedData: true, program: "hm-run", mode: "subscription" };
      const { contract } = await subscribe("beto", { body });
      expect(contract.placeReservedUntil).not.toBeNull();
      expect((await entryOf("beto")).status).toBe("joined");
      expect((await places()).states).toEqual([["Beto", "client", "active"]]);
    });

    it("«Ya no me interesa» se confirma con un POST y le toca a la siguiente persona", async () => {
      const token = await offered();
      expect((await post("decline", { token })).status).toBe(200);
      expect((await entryOf("beto")).status).toBe("left");
      expect(offeredTo()).toEqual([emailOf("beto"), emailOf("caro")]);
      expect((await post("decline", { token })).status).toBe(200);
      expect(offerMail).toHaveBeenCalledTimes(2);
    });

    it("un enlace inventado o vencido no sirve para nada", async () => {
      const token = await offered();
      await prisma.waitlistEntry.updateMany({
        where: { status: "offered" },
        data: { offeredAt: new Date(Date.now() - 49 * HOUR), offerExpiresAt: new Date() },
      });
      for (const bad of [token, "A".repeat(43)]) {
        for (const route of ["continue", "decline"] as const) {
          expect(await post(route, { token: bad })).toMatchObject({
            status: 404,
            body: { error: "offer_unavailable" },
          });
        }
      }
      expect(codeMail).not.toHaveBeenCalled();
    });
  });

  // ─── Amigos ───────────────────────────────────────────────────────────────

  describe("amigos", () => {
    it("la cortesía del 100 % ocupa un lugar de amigos; sin cupón, uno de clientes", async () => {
      await setQuota(2, 2);
      await subscribe("ana", { courtesy: true });
      expect((await places()).used).toEqual({ clients: 0, friends: 1 });
      await subscribe("beto");
      expect((await places()).used).toEqual({ clients: 1, friends: 1 });
    });

    it("un cupón parcial no convierte a nadie en amigo", async () => {
      const { sessionId } = await openCard("ana", "payment");
      fake.applyPromotionCode(sessionId, fake.addPromotionCode({ code: "X", percentOff: 20 }).id);
      await webhook("checkout.session.completed", fake.completeSession(sessionId));
      expect((await places()).used).toEqual({ clients: 1, friends: 0 });
    });

    it("invitado: pasa directo con el cupo lleno, solo con su correo, y al pagar deja la lista", async () => {
      await paid("ana");
      expect((await post("invite", { email: emailOf("beto"), confirmOver: false })).status).toBe(
        200,
      );
      const sent = inviteMail.mock.lastCall![0] as FriendInvitationEmailInput;
      expect(sent.signUpUrl).toContain("http://localhost:3000/");
      expect((await places()).used).toEqual({ clients: 1, friends: 1 });
      expect((await post("transfers", form("caro"), { as: "caro" })).status).toBe(409);

      await subscribe("beto", { courtesy: true });
      expect(await places()).toEqual({
        used: { clients: 1, friends: 1 },
        states: [
          ["Ana", "client", "active"],
          ["Beto", "friend", "active"],
        ],
      });
      expect((await getPanelWaitlist(prisma)).invitations).toEqual([]);
    });

    it("quitar la invitación libera el lugar y ya no pasa directo", async () => {
      await paid("ana");
      await post("invite", { email: emailOf("beto"), confirmOver: false });
      const { id } = await prisma.friendInvitation.findFirstOrThrow();
      expect((await post("uninvite", { invitationId: id })).status).toBe(200);
      expect(await prisma.friendInvitation.count()).toBe(0);
      expect((await post("transfers", form("beto"), { as: "beto" })).status).toBe(409);
      expect(await post("uninvite", { invitationId: id })).toMatchObject({
        status: 409,
        body: { error: "stale_waitlist" },
      });
    });

    it("no invita dos veces, ni a quien ya tiene lugar o espera; si el correo falla no queda invitado", async () => {
      await paid("ana");
      await join("beto");
      const invite = (name: string, confirmOver = false) =>
        post("invite", { email: emailOf(name), confirmOver });
      expect((await invite("ana")).body.error).toBe("already_has_place");
      expect((await invite("beto")).body.error).toBe("cannot_invite");
      inviteMail.mockRejectedValueOnce(new EmailDeliveryError("rechazado"));
      expect((await invite("caro")).status).toBe(502);
      expect(await prisma.friendInvitation.count()).toBe(0);
      expect((await invite("caro")).status).toBe(200);
      expect((await invite("caro")).body.error).toBe("cannot_invite");
      // Cupo de amigos lleno: solo con la confirmación.
      expect((await invite("dani")).body.error).toBe("quota_full");
      expect((await invite("dani", true)).status).toBe(200);
      expect((await places()).used.friends).toBe(2);
    });
  });

  // ─── Panel ────────────────────────────────────────────────────────────────

  describe("el panel", () => {
    it("sin una sesión válida, ninguna acción hace nada", async () => {
      await paid("ana");
      const { entry } = await join("beto");
      for (const panel of [null, "token-inventado"]) {
        for (const [route, body] of [
          ["admit", { entryId: entry.id, friend: false, confirmOver: true }],
          ["invite", { email: emailOf("caro"), confirmOver: true }],
          ["uninvite", { invitationId: entry.id }],
          ["quota", { clients: 9, friends: 9, pin: PIN }],
        ] as const) {
          expect(await post(route, body, { panel })).toMatchObject({
            status: 401,
            body: { error: "session_required" },
          });
        }
      }
      expect(offerMail).not.toHaveBeenCalled();
      expect(inviteMail).not.toHaveBeenCalled();
      expect((await readPlaces(prisma, new Date())).quota).toEqual({ clients: 1, friends: 1 });
    });

    it("admite fuera de turno y por encima del cupo solo si Ferro lo confirma", async () => {
      await paid("ana");
      await join("beto");
      const { entry } = await join("caro");
      const body = { entryId: entry.id, friend: false, confirmOver: false };
      expect((await post("admit", body)).body.error).toBe("quota_full");
      expect(offerMail).not.toHaveBeenCalled();
      expect((await post("admit", { ...body, confirmOver: true })).status).toBe(200);
      expect(offeredTo()).toEqual([emailOf("caro")]);
      expect((await places()).used.clients).toBe(2);
      expect((await post("admit", { ...body, confirmOver: true })).body.error).toBe(
        "stale_waitlist",
      );

      // Con el cupo rebasado, que Caro no quiera su lugar no abre otro para Beto.
      expect((await post("decline", { token: tokenOf(offer()) })).status).toBe(200);
      expect(offeredTo()).toEqual([emailOf("caro")]);
      expect((await entryOf("beto")).status).toBe("waiting");
    });

    it("admitir a un amigo usa un lugar de amigos; si el correo falla, sigue en la lista", async () => {
      await paid("ana");
      const { entry } = await join("beto");
      const body = { entryId: entry.id, friend: true, confirmOver: false };
      offerMail.mockRejectedValueOnce(new EmailDeliveryError("rechazado"));
      expect((await post("admit", body)).status).toBe(502);
      expect((await entryOf("beto")).status).toBe("waiting");
      expect((await post("admit", body)).status).toBe(200);
      expect(offer()).toMatchObject({ friend: true });
      expect((await places()).used).toEqual({ clients: 1, friends: 1 });
    });

    it("cambiar el cupo pide el PIN; al subir avisa a quienes siguen y al bajar nadie pierde su lugar", async () => {
      await paid("ana");
      await join("beto");
      await join("caro");
      expect((await post("quota", { clients: 5, friends: 1, pin: "111222" })).status).toBe(403);
      expect((await readPlaces(prisma, new Date())).quota.clients).toBe(1);

      expect(await post("quota", { clients: 2, friends: 3, pin: PIN })).toMatchObject({
        status: 200,
        body: { offered: 1 },
      });
      expect(offeredTo()).toEqual([emailOf("beto")]);

      expect(await post("quota", { clients: 0, friends: 0, pin: PIN })).toMatchObject({
        body: { offered: 0 },
      });
      expect((await places()).used.clients).toBe(2);
      expect((await entryOf("beto")).status).toBe("offered");
      const audit = JSON.stringify(await prisma.auditLog.findMany());
      expect(audit).not.toContain(PIN);
      expect(audit).not.toContain(tokenOf(offer()));
    });
  });
});
