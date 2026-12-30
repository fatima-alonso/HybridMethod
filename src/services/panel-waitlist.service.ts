import type { PaymentType, PlaceKind } from "@/generated/prisma/client";
import { applicationHref } from "@/content/landing";
import { getConfig } from "@/lib/config";
import { getPrisma, type Db } from "@/lib/prisma";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit } from "./audit.service";
import { EmailDeliveryError, sendFriendInvitationEmail } from "./email.service";
import {
  AlreadyHasPlaceError,
  CannotInviteError,
  NotFoundError,
  QuotaFullError,
  StaleWaitlistError,
} from "./errors";
import { assertPanelPin } from "./panel-pin.service";
import { getQuota, hasPlace, lockPlaces, readPlaces, type Places } from "./places.service";
import type { RequestContext } from "./transfer.service";
import { advanceWaitlistQuietly, offerPlace, sendOffer } from "./waitlist.service";

/**
 * Lista de espera en el panel de Ferro (Fase 17, RF-25, RF-30, DECISIONS A53, SDD §7.9): los lugares, la
 * lista en orden, admitir, invitar a un amigo y cambiar el cupo. Quien llama ya validó la sesión.
 * Solo cambiar el cupo pide el PIN.
 */

export type PanelWaitlistRow = {
  id: string;
  name: string;
  email: string;
  /** E.164 (`+52…`). */
  whatsapp: string;
  programName: string;
  paymentType: PaymentType;
  joinedAt: Date;
  /** Lugar apartado hasta cuándo y de qué cupo; `null` si sigue en espera. */
  offer: { expiresAt: Date; kind: PlaceKind } | null;
};

export type PanelWaitlist = {
  places: Places;
  rows: PanelWaitlistRow[];
  /** Amigos invitados que todavía no pagan. */
  invitations: Array<{ id: string; email: string; name: string | null; invitedAt: Date }>;
};

export async function getPanelWaitlist(
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<PanelWaitlist> {
  const places = await readPlaces(db, now);
  const entries = await db.waitlistEntry.findMany({
    where: { OR: [{ status: "waiting" }, { status: "offered", offerExpiresAt: { gt: now } }] },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { customer: true, program: true },
  });
  const invitations = await db.friendInvitation.findMany({
    where: { joinedAt: null },
    orderBy: { createdAt: "asc" },
  });
  const customers = await db.customer.findMany({
    where: { email: { in: invitations.map(({ email }) => email) } },
    select: { email: true, fullName: true },
  });
  return {
    places,
    rows: entries.map(({ id, customer, program, paymentType, createdAt, ...entry }) => ({
      id,
      name: customer.fullName,
      email: customer.email,
      whatsapp: customer.whatsapp,
      programName: program.name,
      paymentType,
      joinedAt: createdAt,
      offer:
        entry.status === "offered" ? { expiresAt: entry.offerExpiresAt!, kind: entry.kind } : null,
    })),
    invitations: invitations.map(({ id, email, createdAt }) => ({
      id,
      email,
      name: customers.find((customer) => customer.email === email)?.fullName ?? null,
      invitedAt: createdAt,
    })),
  };
}

/** ¿Queda un lugar? Si no, solo se pasa del cupo cuando la ventana se lo advirtió a Ferro. */
function isOverQuota({ used, quota }: Places, kind: PlaceKind, confirmed: boolean): boolean {
  const over = kind === "friend" ? used.friends >= quota.friends : used.clients >= quota.clients;
  if (over && !confirmed) throw new QuotaFullError();
  return over;
}

/**
 * "Admitir": aparta un lugar 48 horas aunque no sea su turno. Si el correo no sale, la persona sigue en
 * la lista y se lanza `EmailDeliveryError`.
 */
export async function admitFromWaitlist(
  input: { entryId: string; friend: boolean; confirmOver: boolean },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<{ expiresAt: Date }> {
  const offer = await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const entry = await tx.waitlistEntry.findUnique({ where: { id: input.entryId } });
    if (!entry) throw new NotFoundError("Entrada de la lista", input.entryId);
    if (entry.status !== "waiting") throw new StaleWaitlistError();
    const kind: PlaceKind = input.friend ? "friend" : "client";
    const overQuota = isOverQuota(await readPlaces(tx, now), kind, input.confirmOver);
    return offerPlace(entry.id, { kind, actor: "ferro", context, overQuota }, tx, now);
  });
  await sendOffer(offer, db);
  return { expiresAt: offer.entry.offerExpiresAt! };
}

/**
 * "Invitar amigo": aparta un lugar de amigos hasta que paga o Ferro quita la invitación. Si el correo no
 * sale, no queda invitado y se lanza `EmailDeliveryError`.
 */
export async function inviteFriend(
  input: { email: string; confirmOver: boolean },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const { email } = input;
  const invitation = await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const open = await tx.friendInvitation.count({ where: { email, joinedAt: null } });
    if (open > 0) throw new CannotInviteError("already_invited");
    const customer = await tx.customer.findUnique({
      where: { email },
      select: {
        id: true,
        waitlistEntries: {
          where: {
            OR: [{ status: "waiting" }, { status: "offered", offerExpiresAt: { gt: now } }],
          },
          select: { id: true },
        },
      },
    });
    if (customer && customer.waitlistEntries.length > 0) throw new CannotInviteError("in_waitlist");
    const places = await readPlaces(tx, now);
    if (customer && hasPlace(places, customer.id)) throw new AlreadyHasPlaceError();
    const overQuota = isOverQuota(places, "friend", input.confirmOver);
    const created = await tx.friendInvitation.create({ data: { email, createdAt: now } });
    await recordAudit(
      {
        action: "friend.invited",
        actor: "ferro",
        entityType: "FriendInvitation",
        entityId: created.id,
        ...context,
        metadata: { overQuota },
      },
      tx,
    );
    return created;
  });
  const { APP_URL, FERRO_WHATSAPP_NUMBER } = getConfig();
  try {
    await sendFriendInvitationEmail({
      to: email,
      email,
      signUpUrl: `${APP_URL}${applicationHref()}`,
      whatsappUrl: FERRO_WHATSAPP_NUMBER
        ? buildWhatsAppLink(FERRO_WHATSAPP_NUMBER, "Hola Ferro, te escribo por tu invitación.")
        : null,
    });
  } catch (error) {
    // Con otro fallo no se sabe si salió: la invitación se queda y Ferro la puede quitar.
    if (error instanceof EmailDeliveryError) {
      await db.friendInvitation.deleteMany({ where: { id: invitation.id, joinedAt: null } });
    }
    throw error;
  }
}

/** "Quitar": borra la invitación (y el correo del amigo) y libera el lugar. */
export async function removeInvitation(
  invitationId: string,
  context: RequestContext = {},
  db = getPrisma(),
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const { count } = await tx.friendInvitation.deleteMany({
      where: { id: invitationId, joinedAt: null },
    });
    if (count === 0) throw new StaleWaitlistError();
    await recordAudit(
      {
        action: "friend.invitation_removed",
        actor: "ferro",
        entityType: "FriendInvitation",
        entityId: invitationId,
        ...context,
      },
      tx,
    );
  });
}

/**
 * "Cambiar cupo", con el PIN. Si sube, se avisa a quienes siguen en la lista; si baja, nadie pierde su
 * lugar. Devuelve cuántos avisos salieron.
 */
export async function changeQuota(
  input: { clients: number; friends: number; pin: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<{ offered: number }> {
  const { clients, friends, pin } = input;
  await assertPanelPin(
    {
      pin,
      pinHash,
      rule: RATE_LIMITS.panelQuotaPin,
      audit: {
        action: "places.quota_pin_failed",
        entityType: "PlaceQuota",
        entityId: "1",
        metadata: { source: "panel" },
      },
    },
    context,
    db,
    now,
  );
  await db.$transaction(async (tx) => {
    await lockPlaces(tx);
    const from = await getQuota(tx);
    await tx.placeQuota.upsert({
      where: { id: 1 },
      create: { id: 1, clients, friends },
      update: { clients, friends },
    });
    await recordAudit(
      {
        action: "places.quota_changed",
        actor: "ferro",
        entityType: "PlaceQuota",
        entityId: "1",
        ...context,
        metadata: { from, to: { clients, friends } },
      },
      tx,
    );
  });
  return { offered: await advanceWaitlistQuietly(db, now) };
}
