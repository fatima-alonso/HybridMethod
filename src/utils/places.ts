import type { PlaceKind, Prisma } from "@/generated/prisma/client";
import { RENEWAL_GRACE_DAYS } from "@/content/places";
import { addDays, businessDate, type DateString } from "@/utils/business-calendar";

/** Reglas del cupo que no necesitan la BD (Fase 17, DECISIONS A53). */

/** Último día en que se le guarda su lugar a quien no ha renovado. */
export function placeHeldThrough(paidMonthEnd: Date): DateString {
  return addDays(businessDate(paidMonthEnd), RENEWAL_GRACE_DAYS);
}

/** ¿Todavía se le guarda? Sí hasta el final del día 7; el día 8 ya se liberó. */
export function isPlaceHeld(paidMonthEnd: Date, now: Date): boolean {
  return businessDate(now) <= placeHeldThrough(paidMonthEnd);
}

/**
 * El último pago decide de qué cupo sale el lugar: una cortesía (cupón del 100 %, se cobró $0) ocupa uno
 * de amigos. No depende del texto del cupón, así Ferro puede cambiarlo en Stripe cuando quiera.
 */
export function kindForPayment(
  payment: { amount: Prisma.Decimal; discountAmount: Prisma.Decimal | null } | null | undefined,
): PlaceKind {
  return payment?.amount.isZero() && payment.discountAmount?.greaterThan(0) ? "friend" : "client";
}
