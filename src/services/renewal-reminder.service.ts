import type {
  Contract,
  Customer,
  Prisma,
  RenewalReminder,
  RenewalReminderKind,
  ServicePeriod,
  Subscription,
} from "@/generated/prisma/client";
import { applicationHref } from "@/content/landing";
import { getConfig } from "@/lib/config";
import { generateToken, hashToken, isWellFormedToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";
import { businessDate, type DateString } from "@/utils/business-calendar";
import { formatBusinessDate } from "@/utils/format";
import { renewalReminderDates, renewalReminderFor } from "@/utils/renewal-reminder";
import { isPlaceHeld } from "@/utils/places";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit } from "./audit.service";
import { effectiveContractStatus, NON_RENEWING } from "./contract.service";
import { EmailDeliveryError, sendRenewalReminderEmail } from "./email.service";
import { RenewalLinkUnavailableError } from "./errors";
import type { RequestContext } from "./transfer.service";

/**
 * Recordatorios de renovación (Fase 16, RF-29, DECISIONS B26, A51, SDD §7.8, §7.11) para quien paga mes
 * a mes con pago único o transferencia: 3 días antes de que termine su último mes pagado, y 3 y 7 días
 * después si no ha renovado. Los manda el cron diario; el cliente puede dejar de recibirlos.
 */

/** Vigencia del enlace para dejar de recibirlos. */
export const RENEWAL_OPT_OUT_TTL_DAYS = 90;
const DAY_MS = 24 * 3600_000;

// ─── A quién le tocan ───────────────────────────────────────────────────────

/** Por qué no se le mandan: `not_applicable` = sin mes pagado o con suscripción. */
type RenewalBlock = "not_applicable" | "before_launch" | "opted_out" | "pending_transfer";

type RenewalCustomer<P> = Pick<Customer, "renewalOptOutAt"> & {
  contracts: Array<
    Pick<Contract, "status" | "paymentType" | "serviceEndDate" | "lastActivityAt"> & {
      subscription: Pick<Subscription, "status"> | null;
      servicePeriods: P[];
    }
  >;
};

/**
 * El último mes pagado del cliente (el que termina más tarde, también si todavía no empieza) y, si no
 * se le mandan recordatorios, por qué. Es la misma regla para el cron y para la ficha.
 */
function renewalState<P extends Pick<ServicePeriod, "endDate" | "remindRenewal">>(
  customer: RenewalCustomer<P>,
  now: Date,
): { period: P | null; block: RenewalBlock | null } {
  const latest = customer.contracts
    .flatMap((contract) => contract.servicePeriods.map((period) => ({ period, contract })))
    .sort((a, b) => b.period.endDate.getTime() - a.period.endDate.getTime())[0];
  const period = latest?.period ?? null;
  // Su última contratación es una suscripción, o tiene una sin terminar que ya no le deja pagar un mes.
  const hasSubscription = customer.contracts.some(
    ({ subscription }) => subscription && subscription.status !== "canceled",
  );
  if (!latest || !NON_RENEWING.includes(latest.contract.paymentType) || hasSubscription) {
    return { period, block: "not_applicable" };
  }
  if (!latest.period.remindRenewal) return { period, block: "before_launch" };
  if (customer.renewalOptOutAt) return { period, block: "opted_out" };
  const pendingTransfer = customer.contracts.some(
    (contract) =>
      contract.paymentType === "transfer" &&
      effectiveContractStatus(contract, now) === "pending_payment",
  );
  return { period, block: pendingTransfer ? "pending_transfer" : null };
}

// ─── Cron diario ────────────────────────────────────────────────────────────

const REMINDER_INCLUDE = {
  contracts: {
    include: { subscription: true, servicePeriods: { include: { program: true } } },
  },
} satisfies Prisma.CustomerInclude;

/**
 * Aparta el recordatorio de hoy de un cliente, o devuelve `null` si no le toca. Lee al cliente con el
 * mismo candado que usan las contrataciones: si en ese momento pide una transferencia, espera.
 */
async function claimReminder(customerId: string, db: ReturnType<typeof getPrisma>, now: Date) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${customerId}, 0))`;
    const customer = await tx.customer.findUniqueOrThrow({
      where: { id: customerId },
      include: REMINDER_INCLUDE,
    });
    const { period, block } = renewalState(customer, now);
    if (!period || block) return null;
    const kind = renewalReminderFor(businessDate(period.endDate), businessDate(now));
    if (!kind) return null;
    const token = generateToken();
    // Se crea antes de enviar: dos ejecuciones a la vez no mandan dos correos.
    const { count } = await tx.renewalReminder.createMany({
      data: {
        servicePeriodId: period.id,
        kind,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + RENEWAL_OPT_OUT_TTL_DAYS * DAY_MS),
        createdAt: now,
      },
      skipDuplicates: true,
    });
    return count === 0 ? null : { customer, period, kind, token };
  });
}

/**
 * Manda los recordatorios de renovación que tocan hoy y devuelve cuántos salieron. Si Resend rechaza
 * uno, se intenta de nuevo al día siguiente mientras todavía aplique; cualquier otro fallo no se repite,
 * para no arriesgar un segundo correo. Un fallo con un cliente no detiene a los demás.
 */
export async function sendRenewalReminders(
  db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  // Solo acota la búsqueda (con margen); los días exactos los decide `renewalReminderFor`.
  const endsNearby = {
    remindRenewal: true,
    endDate: {
      gte: new Date(now.getTime() - 11 * DAY_MS),
      lte: new Date(now.getTime() + 5 * DAY_MS),
    },
  };
  const candidates = await db.customer.findMany({
    where: {
      renewalOptOutAt: null,
      contracts: {
        some: {
          paymentType: { in: [...NON_RENEWING] },
          servicePeriods: { some: endsNearby },
        },
      },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  let sent = 0;
  for (const { id } of candidates) {
    if (await sendReminder(id, db, now)) sent += 1;
  }
  return sent;
}

async function sendReminder(
  customerId: string,
  db: ReturnType<typeof getPrisma>,
  now: Date,
): Promise<boolean> {
  let claim: Awaited<ReturnType<typeof claimReminder>> = null;
  try {
    claim = await claimReminder(customerId, db, now);
    if (!claim) return false;
    const { customer, period, kind, token } = claim;
    const { APP_URL, FERRO_WHATSAPP_NUMBER } = getConfig();
    await sendRenewalReminderEmail({
      kind,
      to: customer.email,
      firstName: firstNameOf(customer),
      programName: period.program.name,
      endsOn: formatBusinessDate(period.endDate),
      // Si salió tarde, su lugar ya se liberó y el correo no lo promete (Fase 17, DECISIONS A53).
      placeHeldUntil: isPlaceHeld(period.endDate, now) ? formatBusinessDate(now) : null,
      renewUrl: `${APP_URL}${applicationHref(period.program.slug)}`,
      whatsappUrl: FERRO_WHATSAPP_NUMBER
        ? buildWhatsAppLink(
            FERRO_WHATSAPP_NUMBER,
            `Hola Ferro, soy ${customer.fullName}. Te escribo por mi mes de ${period.program.name}.`,
          )
        : null,
      optOutUrl: `${APP_URL}/recordatorios/${token}`,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "error desconocido";
    console.error(`[renewal] No salió el recordatorio del cliente ${customerId}:`, reason);
    if (claim && error instanceof EmailDeliveryError) {
      await db.renewalReminder
        .delete({ where: { tokenHash: hashToken(claim.token) } })
        .catch(() => undefined);
    }
    await recordAudit(
      {
        action: "renewal.reminder_failed",
        actor: "system",
        entityType: "Customer",
        entityId: customerId,
        metadata: { reason, ...(claim ? { kind: claim.kind } : {}) },
      },
      db,
    ).catch(() => undefined);
    return false;
  }
  await db.renewalReminder
    .update({ where: { tokenHash: hashToken(claim.token) }, data: { sentAt: now } })
    .catch(() => undefined);
  return true;
}

function firstNameOf(customer: Pick<Customer, "fullName">): string {
  return customer.fullName.trim().split(/\s+/)[0]!;
}

// ─── Dejar de recibirlos ────────────────────────────────────────────────────

/** Lo que ve quien abre el enlace: nada que diga de quién es. */
export type RenewalOptOutView = { state: "unavailable" } | { state: "found"; optedOut: boolean };

async function findLinkCustomer(token: string, db: Db, now: Date) {
  if (!isWellFormedToken(token)) return null;
  const reminder = await db.renewalReminder.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      servicePeriod: {
        select: {
          contract: { select: { customer: { select: { id: true, renewalOptOutAt: true } } } },
        },
      },
    },
  });
  if (!reminder || reminder.expiresAt.getTime() <= now.getTime()) return null;
  return reminder.servicePeriod.contract.customer;
}

/** `GET /recordatorios/[token]`: solo lectura, abrir el enlace no cambia nada. */
export async function getRenewalOptOutView(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<RenewalOptOutView> {
  const customer = await findLinkCustomer(token, db, now);
  if (!customer) return { state: "unavailable" };
  return { state: "found", optedOut: customer.renewalOptOutAt !== null };
}

/** "Dejar de recibirlos". Solo quita estos recordatorios. Repetirlo no cambia nada. */
export async function optOutOfRenewalReminders(
  token: string,
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const customer = await findLinkCustomer(token, db, now);
  if (!customer) throw new RenewalLinkUnavailableError();
  await db.$transaction(async (tx) => {
    const { count } = await tx.customer.updateMany({
      where: { id: customer.id, renewalOptOutAt: null },
      data: { renewalOptOutAt: now },
    });
    if (count === 0) return;
    await recordAudit(
      {
        action: "renewal.opted_out",
        actor: `customer:${customer.id}`,
        entityType: "Customer",
        entityId: customer.id,
        ip: context.ip,
        userAgent: context.userAgent,
      },
      tx,
    );
  });
}

// ─── Ficha del panel ────────────────────────────────────────────────────────

export type PanelRenewalReminder = {
  kind: RenewalReminderKind;
} & (
  | { state: "sent"; at: Date }
  /** Se apartó pero no se supo si salió. */
  | { state: "unconfirmed" }
  | { state: "scheduled"; on: DateString }
  /** Ya toca y todavía puede salir, con el siguiente cron. */
  | { state: "next" }
  | { state: "missed" }
);

export type PanelRenewal = {
  note: Exclude<RenewalBlock, "not_applicable"> | null;
  reminders: PanelRenewalReminder[];
};

/** Recordatorios del último mes pagado, para la ficha; `null` si no le tocan (suscripción). */
export function summarizeRenewal(
  customer: RenewalCustomer<
    Pick<ServicePeriod, "endDate" | "remindRenewal"> & {
      renewalReminders: Array<Pick<RenewalReminder, "kind" | "sentAt">>;
    }
  >,
  now: Date,
): PanelRenewal | null {
  const { period, block } = renewalState(customer, now);
  if (!period || block === "not_applicable") return null;
  if (block === "before_launch") return { note: block, reminders: [] };
  const today = businessDate(now);
  const reminders = renewalReminderDates(businessDate(period.endDate)).map(
    ({ kind, dueOn, lastDay }): PanelRenewalReminder => {
      const stored = period.renewalReminders.find((reminder) => reminder.kind === kind);
      if (stored) {
        return stored.sentAt
          ? { kind, state: "sent", at: stored.sentAt }
          : { kind, state: "unconfirmed" };
      }
      if (today > lastDay) return { kind, state: "missed" };
      return today < dueOn ? { kind, state: "scheduled", on: dueOn } : { kind, state: "next" };
    },
  );
  return {
    note: block,
    // A quien pidió no recibirlos no le sigue ninguno: solo se muestran los que ya salieron.
    reminders:
      block === "opted_out"
        ? reminders.filter(({ state }) => state === "sent" || state === "unconfirmed")
        : reminders,
  };
}
