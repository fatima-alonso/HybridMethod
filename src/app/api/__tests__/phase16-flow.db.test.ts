import { readFileSync } from "node:fs";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hashApprovalPin } from "@/lib/approval-pin";
import { resetConfigCache } from "@/lib/config";
import { hashToken } from "@/lib/crypto";
import { runDailyJobs } from "@/services/cron.service";
import { EmailDeliveryError } from "@/services/email.service";
import type { RenewalReminderEmailInput } from "@/services/email/templates";
import { getPanelCustomer } from "@/services/panel-customers.service";
import { confirmTransferFromPanel } from "@/services/panel-transfers.service";
import { syncProgramCatalog } from "@/services/program.service";
import {
  getRenewalOptOutView,
  RENEWAL_OPT_OUT_TTL_DAYS,
  sendRenewalReminders,
} from "@/services/renewal-reminder.service";
import { requestTransfer } from "@/services/transfer.service";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

/**
 * Fase 16 (RF-13, RF-14, RF-25, RF-29, DECISIONS B26, A51): recordatorios de renovación. Cada fecha y
 * sus límites, a quién no le llegan, que no se repitan, la baja y lo que ve Ferro en la ficha.
 */

type ReminderMail = RenewalReminderEmailInput & { to: string };
const reminderMail = vi.fn();
const ok = vi.hoisted(() => () => Promise.resolve({ mode: "console" }));
vi.mock("@/services/email.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/email.service")>()),
  sendTransferPendingEmail: ok,
  sendTransferConfirmedEmail: ok,
  sendWelcomeEmail: ok,
  sendPaymentReceivedEmail: ok,
  sendTestsRequestEmail: ok,
  sendDailySummaryEmail: ok,
  sendRenewalReminderEmail: (input: unknown) => reminderMail(input),
}));

const stopRoute = await import("../renewal-reminders/stop/route");

const PIN = "482917";
/** 28 de diciembre de 2026, 10:00 en Ciudad de México: el mes termina el 28 de enero de 2027. */
const PAID_AT = new Date("2026-12-28T16:00:00Z");
/** El cron de ese día (8:05 en Ciudad de México). */
const cronOn = (day: string) => new Date(`${day}T14:05:00Z`);
const BEFORE = cronOn("2027-01-25");
const AFTER_3 = cronOn("2027-01-31");
const AFTER_7 = cronOn("2027-02-04");

describe.skipIf(!testDatabaseUrl)("Fase 16 (recordatorios de renovación) con PostgreSQL", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let pinHash: string;
  let ip = 0;

  beforeAll(async () => {
    pinHash = await hashApprovalPin(PIN, 4);
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.FERRO_WHATSAPP_NUMBER = "5215500000000";
    resetConfigCache();
  });
  beforeEach(async () => {
    reminderMail.mockReset().mockResolvedValue({ mode: "console" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await truncateAll(prisma);
    await syncProgramCatalog(prisma);
  });
  afterAll(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.FERRO_WHATSAPP_NUMBER;
    resetConfigCache();
    await prisma.$disconnect();
  });

  async function transfer(name: string, at: Date) {
    const { contract, program } = await requestTransfer(
      {
        verifiedEmail: `${name}@example.com`,
        fullName: "Ana López",
        whatsapp: "+525512345678",
        programSlug: "hm-run",
      },
      {},
      prisma,
      at,
    );
    return { contract, program };
  }

  /** Un cliente con un mes pagado por transferencia, o por la modalidad que se pida. */
  async function paid(
    name = "ana",
    at = PAID_AT,
    paymentType: "transfer" | "one_time" | "subscription" = "transfer",
  ) {
    const { contract, program } = await transfer(name, at);
    await confirmTransferFromPanel(
      {
        contractId: contract.id,
        programSlug: program.slug,
        amount: contract.amount.toFixed(2),
        pin: PIN,
      },
      {},
      prisma,
      at,
      pinHash,
    );
    if (paymentType !== "transfer") {
      await prisma.contract.update({ where: { id: contract.id }, data: { paymentType } });
    }
    return contract;
  }

  const run = (at: Date) => sendRenewalReminders(prisma, at);
  const mail = (index = -1) => reminderMail.mock.calls.at(index)![0] as ReminderMail;
  const kinds = () => reminderMail.mock.calls.map(([input]) => (input as ReminderMail).kind);
  const tokenOf = (input: ReminderMail) => input.optOutUrl.split("/recordatorios/")[1]!;
  const panel = async (customerId: string, now: Date) =>
    (await getPanelCustomer(customerId, prisma, now))!.renewal;

  async function stop(body: object): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await stopRoute.POST(
      new NextRequest("http://localhost:3000/api/renewal-reminders/stop", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.16.0.${++ip % 250}`,
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: await response.json() };
  }

  describe("fechas", () => {
    it.each(["transfer", "one_time"] as const)(
      "con %s salen los tres, cada uno en su día y con sus datos",
      async (type) => {
        await paid("ana", PAID_AT, type);
        const sentOn: string[] = [];
        for (let day = 20; day <= 45; day += 1) {
          const at = new Date(Date.UTC(2027, 0, day, 14, 5));
          if ((await run(at)) > 0) sentOn.push(at.toISOString().slice(0, 10));
        }
        expect(sentOn).toEqual(["2027-01-25", "2027-01-31", "2027-02-04"]);
        expect(kinds()).toEqual(["before_end", "after_3_days", "after_7_days"]);
        expect(mail()).toMatchObject({
          to: "ana@example.com",
          firstName: "Ana",
          programName: "HM RUN",
          endsOn: "28 de enero de 2027",
          renewUrl: expect.stringMatching(/^http:\/\/localhost:3000\/\?programa=hm-run#\w+/),
          whatsappUrl: expect.stringContaining("https://wa.me/5215500000000?text="),
        });
        // Cada correo lleva su propio enlace, y en la BD solo está su hash.
        const tokens = reminderMail.mock.calls.map(([input]) => tokenOf(input as ReminderMail));
        expect(new Set(tokens).size).toBe(3);
        const rows = await prisma.renewalReminder.findMany();
        expect(rows.map((row) => row.tokenHash).sort()).toEqual(tokens.map(hashToken).sort());
        expect(rows.every((row) => row.sentAt !== null)).toBe(true);
      },
    );

    it("el día se cuenta en Ciudad de México, no en UTC", async () => {
      // Termina el 28 de enero a las 23:00 en Ciudad de México, que ya es 29 en UTC.
      await paid("ana", new Date("2026-12-29T05:00:00Z"));
      expect(await run(BEFORE)).toBe(1);
      expect(mail()).toMatchObject({ kind: "before_end", endsOn: "28 de enero de 2027" });
    });

    it("si el cron no corrió, sale hasta 2 días tarde; después ya no, y nunca dos juntos", async () => {
      await paid();
      expect(await run(cronOn("2027-01-28"))).toBe(0); // el de antes ya no aplica
      expect(await run(cronOn("2027-02-02"))).toBe(1);
      expect(kinds()).toEqual(["after_3_days"]);
      expect(await run(cronOn("2027-02-07"))).toBe(0);
    });

    it("forma parte del cron diario, que ya terminó el mes cuando salen los de después", async () => {
      const contract = await paid();
      expect((await runDailyJobs(prisma, BEFORE)).renewalsReminded).toBe(1);
      expect((await runDailyJobs(prisma, AFTER_3)).renewalsReminded).toBe(1);
      expect((await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } })).status).toBe(
        "completed",
      );
      expect((await runDailyJobs(prisma, AFTER_3)).renewalsReminded).toBe(0);
    });
  });

  describe("a quién no le llegan", () => {
    it("quien pagó otro mes entre un correo y otro: sigue el calendario del mes nuevo", async () => {
      await paid();
      expect(await run(BEFORE)).toBe(1);
      await paid("ana", new Date("2027-01-30T16:00:00Z"));
      expect(await run(AFTER_3)).toBe(0);
      expect(await run(AFTER_7)).toBe(0);
      expect(await run(cronOn("2027-02-25"))).toBe(1);
      expect(mail()).toMatchObject({ kind: "before_end", endsOn: "28 de febrero de 2027" });
    });

    it("quien tiene una transferencia por confirmar, hasta que vence", async () => {
      await paid();
      await transfer("ana", new Date("2027-01-28T17:00:00Z"));
      expect(await run(AFTER_3)).toBe(0);
      // Venció el 4 de febrero a las 11:00: el día 5 ya cuenta como sin renovar.
      expect(await run(AFTER_7)).toBe(0);
      expect(await run(cronOn("2027-02-05"))).toBe(1);
      expect(kinds()).toEqual(["after_7_days"]);
    });

    it("un pago con tarjeta que se dejó a medias no los detiene", async () => {
      await paid();
      const { contract } = await transfer("ana", new Date("2027-01-30T17:00:00Z"));
      await prisma.contract.update({
        where: { id: contract.id },
        data: { paymentType: "one_time" },
      });
      expect(await run(AFTER_3)).toBe(1);
    });

    it("quien tiene su último mes con suscripción, aunque antes pagara mes a mes", async () => {
      await paid("ana", new Date("2026-11-28T16:00:00Z"));
      const contract = await paid("ana", PAID_AT, "subscription");
      for (const at of [BEFORE, AFTER_3, AFTER_7]) expect(await run(at)).toBe(0);
      expect(await panel(contract.customerId, BEFORE)).toBeNull();
    });

    it("quien empezó una suscripción que sigue abierta", async () => {
      const contract = await paid();
      const { contract: other, program } = await transfer("ana", new Date("2027-01-29T17:00:00Z"));
      await prisma.contract.update({
        where: { id: other.id },
        data: { paymentType: "subscription" },
      });
      const subscription = await prisma.subscription.create({
        data: {
          customerId: contract.customerId,
          programId: program.id,
          contractId: other.id,
          stripeSubscriptionId: "sub_1",
          status: "incomplete",
        },
      });
      expect(await run(AFTER_3)).toBe(0);
      // Si nunca se pagó y Stripe la cerró, su última contratación pagada sigue siendo el mes suelto.
      await prisma.subscription.update({
        where: { id: subscription.id },
        data: { status: "canceled" },
      });
      expect(await run(AFTER_3)).toBe(1);
    });

    it("quien ya estaba inactivo al publicar; quien seguía activo sí los recibe", async () => {
      const inactive = await paid("ines", new Date(Date.now() - 40 * 24 * 3600_000));
      const active = await paid("ana", new Date());
      // La misma instrucción de la migración, sobre estos datos.
      const migration = readFileSync(
        "prisma/migrations/20261229120000_renewal_reminders/migration.sql",
        "utf8",
      );
      await prisma.$executeRawUnsafe(migration.match(/^UPDATE "service_periods".*;$/m)![0]);

      const period = (contractId: string) =>
        prisma.servicePeriod.findFirstOrThrow({ where: { contractId } });
      const old = await period(inactive.id);
      expect(old.remindRenewal).toBe(false);
      const current = await period(active.id);
      expect(current.remindRenewal).toBe(true);
      const daysAfter = (end: Date, days: number) => new Date(end.getTime() + days * 24 * 3600_000);
      for (const days of [3, 4, 5, 7, 8, 9])
        expect(await run(daysAfter(old.endDate, days))).toBe(0);
      expect(await panel(inactive.customerId, new Date())).toEqual({
        note: "before_launch",
        reminders: [],
      });
      expect(await run(daysAfter(current.endDate, 3))).toBe(1);

      // Si el que estaba inactivo regresa, su mes nuevo sí los lleva.
      await paid("ines", new Date());
      expect(await run(daysAfter(current.endDate, 3))).toBe(1);
      expect(mail().to).toBe("ines@example.com");
    });
  });

  describe("una sola vez", () => {
    it("aunque el cron corra otra vez, o dos a la vez", async () => {
      await paid();
      const both = await Promise.all([run(BEFORE), run(BEFORE)]);
      expect(both.sort()).toEqual([0, 1]);
      expect(await run(BEFORE)).toBe(0);
      expect(await run(cronOn("2027-01-26"))).toBe(0);
      expect(reminderMail).toHaveBeenCalledTimes(1);
    });

    it("si Resend lo rechaza, sale al día siguiente, y los demás clientes no se detienen", async () => {
      await paid("ana");
      await paid("beto");
      reminderMail.mockRejectedValueOnce(new EmailDeliveryError("rechazado"));
      expect(await run(BEFORE)).toBe(1);
      expect(mail().to).toBe("beto@example.com");
      expect(await prisma.renewalReminder.count()).toBe(1);
      expect(await run(cronOn("2027-01-26"))).toBe(1);
      expect(mail().to).toBe("ana@example.com");
      expect(
        await prisma.auditLog.findFirstOrThrow({
          where: { action: "renewal.reminder_failed" },
        }),
      ).toMatchObject({ metadata: { reason: "EmailDeliveryError", kind: "before_end" } });
    });

    it("con cualquier otro fallo no se repite, y la ficha lo dice", async () => {
      const { customerId } = await paid();
      reminderMail.mockRejectedValueOnce(new TypeError("conexión cortada"));
      expect((await runDailyJobs(prisma, BEFORE)).renewalsReminded).toBe(0);
      expect(await run(cronOn("2027-01-26"))).toBe(0);
      expect((await panel(customerId, BEFORE))!.reminders[0]).toEqual({
        kind: "before_end",
        state: "unconfirmed",
      });
    });
  });

  describe("dejar de recibirlos", () => {
    async function firstToken() {
      const contract = await paid("ana", new Date(Date.now() - 34 * 24 * 3600_000));
      const { endDate } = await prisma.servicePeriod.findFirstOrThrow();
      expect(await run(new Date(endDate.getTime() + 3 * 24 * 3600_000))).toBe(1);
      const next = new Date(endDate.getTime() + 7 * 24 * 3600_000);
      return { token: tokenOf(mail()), customerId: contract.customerId, next };
    }
    const optedOutAt = async (id: string) =>
      (await prisma.customer.findUniqueOrThrow({ where: { id } })).renewalOptOutAt;

    it("abrir el enlace no cambia nada; el botón sí, y repetirlo responde lo mismo", async () => {
      const { token, customerId, next } = await firstToken();
      expect(await getRenewalOptOutView(token, prisma)).toEqual({
        state: "found",
        optedOut: false,
      });
      expect(await optedOutAt(customerId)).toBeNull();

      expect(await stop({ token })).toEqual({ status: 200, body: { success: true } });
      const first = await optedOutAt(customerId);
      expect(first).not.toBeNull();
      expect(await getRenewalOptOutView(token, prisma)).toEqual({ state: "found", optedOut: true });
      expect(await stop({ token })).toEqual({ status: 200, body: { success: true } });
      expect(await optedOutAt(customerId)).toEqual(first);
      const audit = await prisma.auditLog.findMany({ where: { action: "renewal.opted_out" } });
      expect(audit).toMatchObject([{ actor: `customer:${customerId}`, entityId: customerId }]);
      expect(JSON.stringify(audit)).not.toContain(token);

      expect(await run(next)).toBe(0);
      expect(await panel(customerId, next)).toEqual({
        note: "opted_out",
        reminders: [expect.objectContaining({ kind: "after_3_days", state: "sent" })],
      });
      // También vale para los meses que pague después.
      const again = await paid("ana", next);
      const { endDate } = await prisma.servicePeriod.findFirstOrThrow({
        where: { contractId: again.id },
      });
      expect(await run(new Date(endDate.getTime() - 3 * 24 * 3600_000))).toBe(0);
    });

    it("con un enlace inventado, incompleto o vencido no cambia nada", async () => {
      const { token, customerId } = await firstToken();
      for (const bad of ["x", "A".repeat(43), `${token}a`]) {
        expect(await stop({ token: bad })).toMatchObject({
          status: 404,
          body: { error: "link_unavailable" },
        });
        expect(await getRenewalOptOutView(bad, prisma)).toEqual({ state: "unavailable" });
      }
      expect((await stop({})).status).toBe(400);
      const { expiresAt, createdAt } = await prisma.renewalReminder.findFirstOrThrow();
      expect(expiresAt.getTime() - createdAt.getTime()).toBe(
        RENEWAL_OPT_OUT_TTL_DAYS * 24 * 3600_000,
      );
      await prisma.renewalReminder.updateMany({ data: { expiresAt: new Date() } });
      expect((await stop({ token })).status).toBe(404);
      expect(await optedOutAt(customerId)).toBeNull();
    });
  });

  describe("ficha del panel", () => {
    it("dice cuáles se enviaron, cuál sigue y cuál ya no salió", async () => {
      const { customerId } = await paid();
      expect(await panel(customerId, PAID_AT)).toEqual({
        note: null,
        reminders: [
          { kind: "before_end", state: "scheduled", on: "2027-01-25" },
          { kind: "after_3_days", state: "scheduled", on: "2027-01-31" },
          { kind: "after_7_days", state: "scheduled", on: "2027-02-04" },
        ],
      });
      await run(BEFORE);
      expect((await panel(customerId, AFTER_3))!.reminders).toEqual([
        { kind: "before_end", state: "sent", at: BEFORE },
        { kind: "after_3_days", state: "next" },
        { kind: "after_7_days", state: "scheduled", on: "2027-02-04" },
      ]);
      expect((await panel(customerId, AFTER_7))!.reminders[1]).toEqual({
        kind: "after_3_days",
        state: "missed",
      });
    });

    it("avisa que están en pausa con una transferencia por confirmar", async () => {
      const { customerId } = await paid();
      await transfer("ana", new Date("2027-01-28T17:00:00Z"));
      expect((await panel(customerId, AFTER_3))!.note).toBe("pending_transfer");
    });
  });
});
