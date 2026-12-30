import type { Customer, PaymentType, PlaceKind, Prisma } from "@/generated/prisma/client";
import { choiceInSentence, OFFER_HOURS, WAITLIST_WHATSAPP } from "@/content/places";
import { getConfig } from "@/lib/config";
import { generateToken, hashToken, isWellFormedToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";
import type { CustomerDataInput } from "@/lib/validations";
import { formatDeadline } from "@/utils/format";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit, type AuditActor } from "./audit.service";
import { upsertVerifiedCustomer } from "./customer.service";
import { EmailDeliveryError, sendPlaceOfferEmail } from "./email.service";
import {
  AlreadyHasPlaceError,
  OfferUnavailableError,
  ProgramUnavailableError,
  SavedDataMissingError,
} from "./errors";
import { closeWaitlistEntry, hasPlace, lockPlaces, readPlaces } from "./places.service";
import { requestVerificationCode, type RequestCodeResult } from "./verification.service";

/**
 * Lista de espera (Fase 17, RF-30, DECISIONS B27, A53, SDD §7.12): entrar, salir, ofrecer los lugares
 * que se liberan y el correo "Ya hay un lugar para ti". Quién ocupa un lugar lo decide `places.service`.
 *
 * Estados de una entrada: `waiting` → `offered` (48 horas) → `joined` (pagó o pidió su transferencia),
 * `expired` (no pagó a tiempo) o `left` (se salió). Una entrada cerrada no se reabre: quien se inscribe
 * otra vez va al final.
 */

type Context = { ip?: string | null; userAgent?: string | null };
type Database = ReturnType<typeof getPrisma>;

export function firstNameOf(customer: Pick<Customer, "fullName">): string {
  return customer.fullName.trim().split(/\s+/)[0]!;
}

// ─── Entrar y salir ─────────────────────────────────────────────────────────

export type JoinWaitlistInput = {
  /** Correo verificado, tomado de la sesión de verificación (nunca del body). */
  verifiedEmail: string;
  fullName: string;
  whatsapp: string;
  programSlug: string;
  paymentType: PaymentType;
};

/**
 * "Unirme a la lista". Si ya estaba, guarda su nueva elección y conserva su lugar en la fila. Lanza
 * `AlreadyHasPlaceError` si ya tiene un lugar.
 */
export async function joinWaitlist(
  input: JoinWaitlistInput,
  context: Context = {},
  db: Database = getPrisma(),
  now: Date = new Date(),
) {
  const { programSlug, paymentType } = input;
  const customerData: CustomerDataInput = {
    fullName: input.fullName,
    email: input.verifiedEmail,
    whatsapp: input.whatsapp,
  };
  const joined = await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const program = await tx.program.findUnique({ where: { slug: programSlug } });
    if (!program || !program.active) throw new ProgramUnavailableError(programSlug);
    const customer = await upsertVerifiedCustomer(customerData, tx);
    if (hasPlace(await readPlaces(tx, now), customer.id)) throw new AlreadyHasPlaceError();
    // Un turno que ya venció y que nadie había cerrado.
    await expireOffers(tx, now);
    const current = await tx.waitlistEntry.findFirst({
      where: { customerId: customer.id, status: "waiting" },
    });
    const choice = { programId: program.id, paymentType };
    const entry = current
      ? await tx.waitlistEntry.update({ where: { id: current.id }, data: choice })
      : await tx.waitlistEntry.create({
          data: { ...choice, customerId: customer.id, createdAt: now },
        });
    if (!current) {
      await recordAudit(
        {
          action: "waitlist.joined",
          actor: `customer:${customer.id}`,
          entityType: "WaitlistEntry",
          entityId: entry.id,
          ...context,
          metadata: { program: program.slug, paymentType },
        },
        tx,
      );
    }
    return { entry, customer, program };
  });
  // Si justo se liberó un lugar, se le ofrece a quien sigue.
  await advanceWaitlistQuietly(db, now);
  return joined;
}

async function leave(
  customerId: string,
  entryId: string,
  context: Context,
  db: Database,
  now: Date,
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const open = await tx.waitlistEntry.count({
      where: { id: entryId, status: { in: ["waiting", "offered"] } },
    });
    if (open === 0) return;
    // Si había abierto el pago con tarjeta, ese lugar también se suelta. El contrato va antes que la
    // entrada, en el mismo orden que los pagos, para que no se bloqueen entre sí.
    await tx.contract.updateMany({
      where: { customerId, status: "pending_payment" },
      data: { placeReservedUntil: null },
    });
    await closeWaitlistEntry(customerId, "left", tx, now);
    await recordAudit(
      {
        action: "waitlist.left",
        actor: `customer:${customerId}`,
        entityType: "WaitlistEntry",
        entityId: entryId,
        ...context,
      },
      tx,
    );
  });
  await advanceWaitlistQuietly(db, now);
}

/** "Salir de la lista", con el correo verificado en la sesión. Repetirlo no cambia nada. */
export async function leaveWaitlist(
  verifiedEmail: string,
  context: Context = {},
  db: Database = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const entry = await db.waitlistEntry.findFirst({
    where: { customer: { email: verifiedEmail }, status: { in: ["waiting", "offered"] } },
  });
  if (entry) await leave(entry.customerId, entry.id, context, db, now);
}

/**
 * Nombre y WhatsApp guardados del cliente de la sesión, para quien continúa desde su correo sin llenar
 * sus datos otra vez. Nunca se mandan al navegador.
 */
export async function getSavedContact(
  verifiedEmail: string,
  db: Db = getPrisma(),
): Promise<Pick<Customer, "fullName" | "whatsapp">> {
  const customer = await db.customer.findUnique({
    where: { email: verifiedEmail },
    select: { fullName: true, whatsapp: true },
  });
  if (!customer) throw new SavedDataMissingError();
  return customer;
}

// ─── Ofrecer un lugar ───────────────────────────────────────────────────────

const OFFER_INCLUDE = { customer: true, program: true } satisfies Prisma.WaitlistEntryInclude;
type EntryWithRelations = Prisma.WaitlistEntryGetPayload<{ include: typeof OFFER_INCLUDE }>;
export type Offer = { entry: EntryWithRelations; token: string };

/** Los turnos de 48 horas que ya pasaron salen de la lista. */
async function expireOffers(tx: Prisma.TransactionClient, now: Date): Promise<void> {
  await tx.waitlistEntry.updateMany({
    where: { status: "offered", offerExpiresAt: { lte: now } },
    data: { status: "expired", closedAt: now },
  });
}

/** Aparta un lugar para una entrada en espera. Quien llama tiene `lockPlaces`. */
export async function offerPlace(
  entryId: string,
  options: { kind: PlaceKind; actor: AuditActor; context?: Context; overQuota?: boolean },
  tx: Prisma.TransactionClient,
  now: Date,
): Promise<Offer> {
  const token = generateToken();
  const entry = await tx.waitlistEntry.update({
    where: { id: entryId, status: "waiting" },
    data: {
      status: "offered",
      kind: options.kind,
      tokenHash: hashToken(token),
      offeredAt: now,
      offerExpiresAt: new Date(now.getTime() + OFFER_HOURS * 3600_000),
    },
    include: OFFER_INCLUDE,
  });
  await recordAudit(
    {
      action: "waitlist.offered",
      actor: options.actor,
      entityType: "WaitlistEntry",
      entityId: entry.id,
      ...options.context,
      metadata: { kind: options.kind, overQuota: options.overQuota ?? false },
    },
    tx,
  );
  return { entry, token };
}

/**
 * Manda "Ya hay un lugar para ti". Si Resend lo rechaza, la persona vuelve a su lugar en la fila (sin
 * el correo no podría usar sus 48 horas) y lanza el error. Con otro fallo no se sabe si salió: el lugar
 * se queda apartado.
 */
export async function sendOffer({ entry, token }: Offer, db: Database): Promise<void> {
  const { APP_URL, FERRO_WHATSAPP_NUMBER } = getConfig();
  const { customer, program } = entry;
  try {
    await sendPlaceOfferEmail({
      to: customer.email,
      firstName: firstNameOf(customer),
      programName: program.name,
      paymentType: choiceInSentence(entry.paymentType),
      friend: entry.kind === "friend",
      expiresAt: formatDeadline(entry.offerExpiresAt!),
      continueUrl: `${APP_URL}/lugar/${token}`,
      declineUrl: `${APP_URL}/lugar/${token}/salir`,
      whatsappUrl: FERRO_WHATSAPP_NUMBER
        ? buildWhatsAppLink(
            FERRO_WHATSAPP_NUMBER,
            WAITLIST_WHATSAPP(customer.fullName, program.name),
          )
        : null,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "error desconocido";
    console.error(`[waitlist] No salió el aviso de lugar de la entrada ${entry.id}:`, reason);
    if (error instanceof EmailDeliveryError) {
      await db.waitlistEntry.updateMany({
        where: { id: entry.id, status: "offered", tokenHash: hashToken(token) },
        data: {
          status: "waiting",
          kind: "client",
          tokenHash: null,
          offeredAt: null,
          offerExpiresAt: null,
        },
      });
    }
    await recordAudit(
      {
        action: "waitlist.offer_failed",
        actor: "system",
        entityType: "WaitlistEntry",
        entityId: entry.id,
        metadata: { reason },
      },
      db,
    ).catch(() => undefined);
    throw error;
  }
}

/**
 * Cierra los turnos vencidos y ofrece los lugares de clientes libres, en orden. Se llama cuando algo
 * pudo liberar un lugar y en el cron diario; repetirla no manda nada dos veces. Devuelve cuántos avisos
 * salieron.
 */
export async function advanceWaitlist(
  db: Database = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const open = await db.waitlistEntry.count({ where: { status: { in: ["waiting", "offered"] } } });
  if (open === 0) return 0;
  let sent = 0;
  // A quien Resend le rechazó el correo no se le vuelve a ofrecer en esta vuelta.
  const failed: string[] = [];
  for (;;) {
    const offer = await db.$transaction(async (tx) => {
      await lockPlaces(tx);
      await expireOffers(tx, now);
      const next = await tx.waitlistEntry.findFirst({
        where: { status: "waiting", id: { notIn: failed } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      if (!next) return null;
      const { used, quota } = await readPlaces(tx, now);
      if (used.clients >= quota.clients) return null;
      return offerPlace(next.id, { kind: "client", actor: "system" }, tx, now);
    });
    if (!offer) return sent;
    try {
      await sendOffer(offer, db);
      sent += 1;
    } catch {
      failed.push(offer.entry.id);
    }
  }
}

/** `advanceWaitlist` para después de otra operación: si falla, se registra y lo intenta el cron. */
export async function advanceWaitlistQuietly(db: Database, now: Date): Promise<number> {
  try {
    return await advanceWaitlist(db, now);
  } catch (error) {
    console.error(
      "[waitlist] No se pudo avanzar la lista:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return 0;
  }
}

// ─── El enlace del correo ───────────────────────────────────────────────────

export type OfferView = {
  firstName: string;
  programSlug: string;
  programName: string;
  paymentType: PaymentType;
  friend: boolean;
  expiresAt: Date;
};

async function findOffer(token: string, db: Db, now: Date): Promise<EntryWithRelations | null> {
  if (!isWellFormedToken(token)) return null;
  const entry = await db.waitlistEntry.findUnique({
    where: { tokenHash: hashToken(token) },
    include: OFFER_INCLUDE,
  });
  return entry?.status === "offered" && entry.offerExpiresAt! > now ? entry : null;
}

/** `GET /lugar/[token]`: solo lectura. No muestra el correo ni el WhatsApp. */
export async function getOfferView(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<OfferView | null> {
  const entry = await findOffer(token, db, now);
  if (!entry) return null;
  return {
    firstName: firstNameOf(entry.customer),
    programSlug: entry.program.slug,
    programName: entry.program.name,
    paymentType: entry.paymentType,
    friend: entry.kind === "friend",
    expiresAt: entry.offerExpiresAt!,
  };
}

/**
 * "Continuar con mi pago": manda un código al correo de quien tiene el lugar. El enlace por sí solo no
 * crea una contratación (RN-12): hace falta ese código.
 */
export async function requestOfferCode(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<{ email: string; result: RequestCodeResult }> {
  const entry = await findOffer(token, db, now);
  if (!entry) throw new OfferUnavailableError();
  const { email } = entry.customer;
  return { email, result: await requestVerificationCode(email, db, now) };
}

/**
 * "Ya no me interesa", confirmado con el botón: sale de la lista y el lugar se le ofrece a quien sigue.
 * Repetirlo responde lo mismo.
 */
export async function declineOffer(
  token: string,
  context: Context = {},
  db: Database = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const entry = await findOffer(token, db, now);
  if (entry) {
    await leave(entry.customerId, entry.id, context, db, now);
    return;
  }
  const already = isWellFormedToken(token)
    ? await db.waitlistEntry.count({ where: { tokenHash: hashToken(token), status: "left" } })
    : 0;
  if (already === 0) throw new OfferUnavailableError();
}
