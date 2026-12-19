import { getPrisma, type Db } from "@/lib/prisma";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/validations";

import { findCustomerIdByEmail } from "./customer.service";
import { sendVerificationCodeEmail } from "./email.service";
import {
  ONE_TIME_CODE_MAX_ATTEMPTS,
  ONE_TIME_CODE_TTL_MS,
  issueOneTimeCode,
  verifyOneTimeCode,
  type VerifyCodeResult,
} from "./one-time-code.service";

/**
 * Verificación de correo con OTP (RF-15, SDD §7.1, §9.4, DECISIONS A4). Usa la pieza genérica de
 * códigos de un solo uso (`one-time-code.service`, DECISIONS A43) con el propósito
 * `customer_verification`.
 *
 * - Siempre se envía un código, exista o no el correo; la respuesta pública es la misma.
 * - Código de 6 dígitos; solo se guarda su HMAC; vence en 10 minutos; 5 intentos; un solo uso.
 * - Solo vale el código más reciente de cada correo: pedir uno nuevo deja sin efecto el anterior.
 * - Un código por correo cada 60 s y 5 por hora (además del límite por IP en la ruta).
 */

export const OTP_TTL_MS = ONE_TIME_CODE_TTL_MS;
export const OTP_MAX_ATTEMPTS = ONE_TIME_CODE_MAX_ATTEMPTS;

export type RequestCodeResult =
  { status: "sent" } | { status: "rate_limited"; retryAfterSeconds: number };

/**
 * Genera y envía un código. Lanza `EmailDeliveryError` si el correo no se pudo enviar (el
 * código guardado queda sin efecto en cuanto se pida otro).
 */
export async function requestVerificationCode(
  rawEmail: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<RequestCodeResult> {
  const email = normalizeEmail(rawEmail);
  // Uso interno: asocia el código al cliente si ya existe. Nunca se refleja en la respuesta.
  const customerId = await findCustomerIdByEmail(email, db);
  const issued = await issueOneTimeCode(
    {
      email,
      purpose: "customer_verification",
      customerId,
      limits: {
        cooldown: RATE_LIMITS.otpRequestEmailCooldown,
        hourly: RATE_LIMITS.otpRequestEmailHourly,
      },
    },
    db,
    now,
  );
  if (issued.status === "rate_limited") return issued;

  await sendVerificationCodeEmail({
    to: issued.email,
    code: issued.code,
    expiresInMinutes: issued.expiresInMinutes,
  });
  return { status: "sent" };
}

export type ConfirmCodeResult = VerifyCodeResult;

/** Valida un código de verificación de correo (ver `verifyOneTimeCode`). */
export function confirmVerificationCode(
  rawEmail: string,
  code: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<ConfirmCodeResult> {
  return verifyOneTimeCode({ email: rawEmail, purpose: "customer_verification", code }, db, now);
}

/**
 * Cuánto se guardan los códigos después de vencer (Fase 7C, DECISIONS A36). Solo sirven mientras
 * están vigentes (10 minutos); un día después ya no hacen falta ni para revisar un problema, y
 * guardan el correo de personas que quizá nunca se inscribieron.
 */
export const OTP_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * Borra los códigos que vencieron hace más de un día (cron diario), de cualquier propósito
 * (también los del panel). Devuelve cuántos borró.
 */
export async function purgeOldVerificationCodes(
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const { count } = await db.oTPVerification.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - OTP_RETENTION_MS) } },
  });
  return count;
}
