import type { OneTimeCodePurpose } from "@/generated/prisma/client";
import { generateOtpCode, hashOtpCode, safeEqual } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";
import { consumeRateLimit, type RateLimitRule } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/validations";

/**
 * Códigos de un solo uso enviados a un correo (SDD §9.4, DECISIONS A4, A43). Pieza genérica: la
 * usan la verificación de correo de los clientes (`verification.service`), el inicio de sesión del
 * panel (`panel-auth.service`) y el cambio de correo de un cliente (`panel-customer-edit.service`). Cada código pertenece a un **propósito** y solo vale para él.
 *
 * - Código de 6 dígitos aleatorio criptográficamente seguro; solo se guarda su HMAC (ligado al
 *   correo); vence en 10 minutos; 5 intentos; un solo uso.
 * - Solo vale el código más reciente de cada correo y propósito: pedir otro anula el anterior.
 * - Límite por correo (un código cada 60 s y 5 por hora, con reglas propias de cada propósito).
 *
 * Este módulo no envía correos: devuelve el código y quien lo pide decide la plantilla.
 */

export const ONE_TIME_CODE_TTL_MS = 10 * 60 * 1000;
export const ONE_TIME_CODE_MAX_ATTEMPTS = 5;

export type IssueCodeLimits = { cooldown: RateLimitRule; hourly: RateLimitRule };

export type IssueCodeResult =
  | { status: "issued"; email: string; code: string; expiresInMinutes: number }
  | { status: "rate_limited"; retryAfterSeconds: number };

/**
 * Cuenta el pedido en los límites del correo y, si cabe, guarda un código nuevo. El rate limit
 * se consume **antes** de saber nada del correo, así que la respuesta no revela si existe.
 */
export async function issueOneTimeCode(
  input: {
    email: string;
    purpose: OneTimeCodePurpose;
    limits: IssueCodeLimits;
    /** Cliente al que se asocia el código (solo uso interno). */
    customerId?: string | null;
  },
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<IssueCodeResult> {
  const email = normalizeEmail(input.email);
  const cooldown = await consumeRateLimit(input.limits.cooldown, email, db, now);
  if (!cooldown.allowed) {
    return { status: "rate_limited", retryAfterSeconds: cooldown.retryAfterSeconds };
  }
  const hourly = await consumeRateLimit(input.limits.hourly, email, db, now);
  if (!hourly.allowed) {
    return { status: "rate_limited", retryAfterSeconds: hourly.retryAfterSeconds };
  }

  const code = generateOtpCode();
  await db.oTPVerification.create({
    data: {
      email,
      purpose: input.purpose,
      customerId: input.customerId ?? null,
      codeHash: hashOtpCode(email, code),
      expiresAt: new Date(now.getTime() + ONE_TIME_CODE_TTL_MS),
      createdAt: now,
    },
  });
  return {
    status: "issued",
    email,
    code,
    expiresInMinutes: Math.round(ONE_TIME_CODE_TTL_MS / 60_000),
  };
}

export type VerifyCodeResult =
  | { status: "verified"; email: string }
  | { status: "invalid"; remainingAttempts: number }
  /** No hay código vigente: venció, ya se usó o nunca se pidió. */
  | { status: "expired" }
  | { status: "too_many_attempts" };

/**
 * Valida un código. Cada intento cuenta (también el correcto) y se registra antes de comparar,
 * con un compare-and-set, para que intentos simultáneos no superen el máximo.
 *
 * `secondFactor` (opcional) se comprueba solo si el código es correcto, dentro del mismo intento:
 * si falla, el intento cuenta como incorrecto y el código **no** se consume (p. ej. el PIN del
 * panel). Así cada código permite como máximo 5 intentos de código y segundo factor juntos.
 */
export async function verifyOneTimeCode(
  input: {
    email: string;
    purpose: OneTimeCodePurpose;
    code: string;
    /** Si viene, el código tiene que haberse pedido para ese cliente. */
    customerId?: string;
    secondFactor?: () => Promise<boolean>;
  },
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<VerifyCodeResult> {
  const email = normalizeEmail(input.email);
  const otp = await db.oTPVerification.findFirst({
    where: { email, purpose: input.purpose },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.verifiedAt || otp.expiresAt.getTime() <= now.getTime()) {
    return { status: "expired" };
  }
  if (input.customerId && otp.customerId !== input.customerId) return { status: "expired" };
  if (otp.attempts >= ONE_TIME_CODE_MAX_ATTEMPTS) return { status: "too_many_attempts" };

  const counted = await db.oTPVerification.updateMany({
    where: { id: otp.id, verifiedAt: null, attempts: { lt: ONE_TIME_CODE_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) return { status: "too_many_attempts" };
  const attempts = otp.attempts + 1;

  const codeMatches = safeEqual(otp.codeHash, hashOtpCode(email, input.code));
  const factorMatches = codeMatches && (input.secondFactor ? await input.secondFactor() : true);
  if (!factorMatches) {
    const remainingAttempts = ONE_TIME_CODE_MAX_ATTEMPTS - attempts;
    return remainingAttempts > 0
      ? { status: "invalid", remainingAttempts }
      : { status: "too_many_attempts" };
  }

  // Un solo uso: solo una solicitud puede marcarlo como verificado.
  const used = await db.oTPVerification.updateMany({
    where: { id: otp.id, verifiedAt: null },
    data: { verifiedAt: now },
  });
  if (used.count === 0) return { status: "expired" };
  return { status: "verified", email };
}
