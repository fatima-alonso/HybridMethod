import type {
  ContractStatus,
  PaymentType,
  PlaceKind,
  Prisma,
  WaitlistEntry,
} from "@/generated/prisma/client";
import { DEFAULT_QUOTA } from "@/content/places";
import type { Db } from "@/lib/prisma";
import { isPlaceHeld, kindForPayment } from "@/utils/places";

import { effectiveContractStatus } from "./contract.service";
import { NoPlaceError } from "./errors";

/**
 * Cupo (Fase 17, RF-30, DECISIONS B27, A53, SDD §7.12): quién ocupa un lugar y si cabe alguien más.
 *
 * Ocupa un lugar, y siempre uno solo por persona:
 * 1. quien tiene un mes pagado vigente (o una suscripción que sigue viva);
 * 2. quien no ha renovado, hasta el final del día 7 después de que terminó su mes. Quien canceló su
 *    suscripción lo libera al terminar;
 * 3. un amigo invitado que todavía no paga;
 * 4. quien tiene un lugar apartado de la lista de espera, 48 horas;
 * 5. una transferencia por confirmar;
 * 6. un pago con tarjeta que se está haciendo (`Contract.placeReservedUntil`).
 *
 * Nada de esto se guarda como contador: se calcula de los datos cada vez, así que no se desajusta.
 */

export type PlaceState = "active" | "renewing" | "invited" | "offered" | "transfer" | "paying";

export type Place = {
  /** `null` en un invitado que todavía no se inscribe. */
  customerId: string | null;
  /** Nombre, o el correo si es un invitado que todavía no se inscribe. */
  name: string;
  kind: PlaceKind;
  state: PlaceState;
};

export type Quota = { clients: number; friends: number };
export type Places = {
  list: Place[];
  used: Quota;
  quota: Quota;
};

/** Un solo candado para todo el cupo: dos personas nunca toman el último lugar a la vez. */
export async function lockPlaces(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('places', 17))`;
}

export async function getQuota(db: Db): Promise<Quota> {
  const row = await db.placeQuota.findUnique({ where: { id: 1 } });
  return row ? { clients: row.clients, friends: row.friends } : { ...DEFAULT_QUOTA };
}

const ORDER: readonly PlaceState[] = [
  "active",
  "renewing",
  "invited",
  "offered",
  "transfer",
  "paying",
];

const CONTRACT_INCLUDE = {
  customer: { select: { fullName: true } },
  subscription: { select: { endedByFailedPayment: true } },
  payments: {
    where: { status: "succeeded" },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { amount: true, discountAmount: true },
  },
} satisfies Prisma.ContractInclude;

type PlaceContract = Prisma.ContractGetPayload<{ include: typeof CONTRACT_INCLUDE }>;

/** Lugar que da un contrato, o `null`. */
function contractPlace(contract: PlaceContract, now: Date): Omit<Place, "customerId"> | null {
  const { subscription, serviceEndDate } = contract;
  const { fullName: name } = contract.customer;
  const status = effectiveContractStatus(contract, now);
  if (status === "expired") return null;
  if (status === "pending_payment") {
    if (contract.paymentType === "transfer") return { name, kind: "client", state: "transfer" };
    const paying = contract.placeReservedUntil && contract.placeReservedUntil > now;
    return paying ? { name, kind: "client", state: "paying" } : null;
  }
  const kind = kindForPayment(contract.payments[0]);
  if (status === "completed" || status === "cancelled") {
    const keeps = status === "completed" || subscription?.endedByFailedPayment;
    return keeps && serviceEndDate && isPlaceHeld(serviceEndDate, now)
      ? { name, kind, state: "renewing" }
      : null;
  }
  return { name, kind, state: "active" };
}

const ENDED: readonly ContractStatus[] = ["completed", "cancelled"];
const GRACE_SEARCH_MS = 10 * 24 * 3600_000;

/**
 * Todos los lugares ocupados y apartados. Lee primero la lista y las invitaciones, y después los
 * contratos: si alguien paga en medio, sale en alguna de las dos lecturas y nunca en ninguna.
 */
export async function readPlaces(db: Db, now: Date): Promise<Places> {
  const quota = await getQuota(db);
  const offers = await db.waitlistEntry.findMany({
    where: { status: "offered", offerExpiresAt: { gt: now } },
    include: { customer: { select: { fullName: true } } },
    orderBy: { createdAt: "asc" },
  });
  const invitations = await db.friendInvitation.findMany({
    where: { joinedAt: null },
    orderBy: { createdAt: "asc" },
  });
  const invited = await db.customer.findMany({
    where: { email: { in: invitations.map(({ email }) => email) } },
    select: { id: true, email: true, fullName: true },
  });
  const contracts = await db.contract.findMany({
    where: {
      OR: [
        { status: { in: ["scheduled", "active", "payment_failed"] } },
        // Solo acota la búsqueda (con margen); el día exacto lo decide `isPlaceHeld`.
        {
          status: { in: ["completed", "cancelled"] },
          serviceEndDate: { gte: new Date(now.getTime() - GRACE_SEARCH_MS) },
        },
        { status: "pending_payment", paymentType: "transfer" },
        { status: "pending_payment", placeReservedUntil: { gt: now } },
      ],
    },
    include: CONTRACT_INCLUDE,
    orderBy: { createdAt: "asc" },
  });

  // De los meses que ya terminaron solo cuenta el último: quien canceló su suscripción no conserva su
  // lugar por un mes anterior.
  const isLatestEnded = (contract: PlaceContract) =>
    !ENDED.includes(contract.status) ||
    !contracts.some(
      (other) =>
        other.customerId === contract.customerId &&
        ENDED.includes(other.status) &&
        other.serviceEndDate! > contract.serviceEndDate!,
    );

  const candidates: Place[] = [
    ...contracts.filter(isLatestEnded).flatMap((contract) => {
      const place = contractPlace(contract, now);
      return place ? [{ customerId: contract.customerId, ...place }] : [];
    }),
    ...invitations.map(({ email }): Place => {
      const customer = invited.find((c) => c.email === email);
      return {
        customerId: customer?.id ?? null,
        name: customer?.fullName ?? email,
        kind: "friend",
        state: "invited",
      };
    }),
    ...offers.map(({ customerId, customer, kind }): Place => ({
      customerId,
      name: customer.fullName,
      kind,
      state: "offered",
    })),
  ];
  // Uno por persona: se queda el estado que va primero en `ORDER`.
  const taken = new Set<string>();
  const list = candidates
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
    .filter(({ customerId }) => {
      if (!customerId) return true;
      if (taken.has(customerId)) return false;
      taken.add(customerId);
      return true;
    });
  const count = (kind: PlaceKind) => list.filter((place) => place.kind === kind).length;
  return { list, quota, used: { clients: count("client"), friends: count("friend") } };
}

export function hasPlace(places: Places, customerId: string): boolean {
  return places.list.some((place) => place.customerId === customerId);
}

/** Lo que eligió quien ya está en la lista. */
export type WaitingChoice = { programSlug: string; programName: string; paymentType: PaymentType };

/**
 * Deja pasar a la contratación a quien ya tiene un lugar (renovaciones, invitados, turnos de la lista)
 * o cabe en el cupo de clientes sin adelantarse a nadie que espera. Si no, lanza `NoPlaceError`: quien
 * llama está dentro de una transacción con `lockPlaces`, así que no se guarda nada.
 */
export async function assertPlace(
  customerId: string,
  tx: Prisma.TransactionClient,
  now: Date,
): Promise<void> {
  const places = await readPlaces(tx, now);
  if (hasPlace(places, customerId)) return;
  const waiting = await tx.waitlistEntry.findMany({
    where: { status: "waiting" },
    include: { program: true },
  });
  if (waiting.length === 0 && places.used.clients < places.quota.clients) return;
  const own = waiting.find((entry) => entry.customerId === customerId);
  throw new NoPlaceError(
    own
      ? {
          programSlug: own.program.slug,
          programName: own.program.name,
          paymentType: own.paymentType,
        }
      : null,
  );
}

/** Lo que dura abierto el formulario de Stripe. 30 minutos es el mínimo que acepta; uno más de margen. */
export const CHECKOUT_SESSION_MINUTES = 31;
/** El lugar se aparta un poco más, para que el aviso del pago alcance a llegar. */
const RESERVATION_MINUTES = CHECKOUT_SESSION_MINUTES + 5;
/** Un pago que tarda en acreditarse (p. ej. OXXO). */
const ASYNC_PAYMENT_DAYS = 7;

const minutesAfter = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60_000);

/** Aparta el lugar mientras el cliente paga con tarjeta. */
export async function reservePlaceForCheckout(contractId: string, db: Db, now: Date) {
  await db.contract.updateMany({
    where: { id: contractId, status: "pending_payment" },
    data: { placeReservedUntil: minutesAfter(now, RESERVATION_MINUTES) },
  });
}

/** Ya pagó, pero el dinero todavía no se acredita: su lugar no se ofrece a nadie. */
export async function reservePlaceForAsyncPayment(contractId: string, db: Db, now: Date) {
  await db.contract.updateMany({
    where: { id: contractId, status: "pending_payment" },
    data: { placeReservedUntil: minutesAfter(now, ASYNC_PAYMENT_DAYS * 24 * 60) },
  });
}

export async function releaseCheckoutPlace(contractId: string, db: Db) {
  await db.contract.updateMany({
    where: { id: contractId },
    data: { placeReservedUntil: null },
  });
}

/** El cliente ya contrató por transferencia: sale de la lista y su lugar lo ocupa la transferencia. */
export async function closeWaitlistEntry(
  customerId: string,
  status: Extract<WaitlistEntry["status"], "joined" | "left">,
  db: Db,
  now: Date,
): Promise<boolean> {
  const { count } = await db.waitlistEntry.updateMany({
    where: { customerId, status: { in: ["waiting", "offered"] } },
    data: { status, closedAt: now },
  });
  return count > 0;
}

/**
 * El cliente pagó: su lugar ya lo da el mes pagado. Va en la misma transacción que el pago, para
 * cualquier forma de pago.
 */
export async function settlePlaceHolds(customerId: string, db: Db, now: Date): Promise<void> {
  await closeWaitlistEntry(customerId, "joined", db, now);
  const { email } = await db.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { email: true },
  });
  await db.friendInvitation.updateMany({
    where: { email, joinedAt: null },
    data: { joinedAt: now },
  });
}
