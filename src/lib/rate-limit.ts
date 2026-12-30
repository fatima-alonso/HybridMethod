import { deriveKey, hmacSha256 } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";

/**
 * Rate limit de ventana fija guardado en PostgreSQL (SDD §9.4, DECISIONS A16).
 *
 * En Vercel cada instancia tiene su propia memoria, así que un contador en memoria no limitaría
 * nada. El contador vive en `rate_limit_buckets` y se actualiza con un solo
 * `INSERT … ON CONFLICT DO UPDATE` (atómico ante solicitudes simultáneas).
 *
 * El identificador (IP o correo) nunca se guarda en claro: la clave es un HMAC con una clave del
 * servidor.
 */

export type RateLimitRule = {
  /** Alcance del límite, p. ej. `otp-request:ip`. */
  scope: string;
  limit: number;
  windowMs: number;
};

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export function rateLimitKey(scope: string, identifier: string): string {
  const digest = hmacSha256(deriveKey("rate-limit"), identifier).toString("hex");
  return `${scope}:${digest}`;
}

/**
 * Cuenta un intento. Si la ventana anterior ya terminó, empieza una nueva con `count = 1`.
 * Devuelve si el intento está dentro del límite y, si no, cuántos segundos faltan.
 */
export async function consumeRateLimit(
  rule: RateLimitRule,
  identifier: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const key = rateLimitKey(rule.scope, identifier);
  const windowStartedBefore = new Date(now.getTime() - rule.windowMs);
  const rows = await db.$queryRaw<Array<{ count: number; windowStart: Date }>>`
    INSERT INTO "rate_limit_buckets" ("key", "count", "windowStart")
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limit_buckets"."windowStart" <= ${windowStartedBefore}
                     THEN 1 ELSE "rate_limit_buckets"."count" + 1 END,
      "windowStart" = CASE WHEN "rate_limit_buckets"."windowStart" <= ${windowStartedBefore}
                     THEN ${now} ELSE "rate_limit_buckets"."windowStart" END
    RETURNING "count", "windowStart"`;
  const row = rows[0];
  if (!row) throw new Error("El rate limit no devolvió el contador.");
  if (row.count <= rule.limit) return { allowed: true };
  const resetAt = row.windowStart.getTime() + rule.windowMs;
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now.getTime()) / 1000)),
  };
}

/**
 * Bloqueo temporal por intentos fallidos (p. ej. el PIN al enviar un plan, DECISIONS A45). Cuenta un
 * intento ANTES de comprobarlo, de forma atómica: con solicitudes simultáneas nunca se prueban más
 * de `rule.limit`. Al llegar al límite, bloquea `rule.windowMs` desde el último intento; los que
 * llegan durante el bloqueo no lo alargan. Si el intento es correcto, `clearAttempts` lo borra.
 */
export async function reserveAttempt(
  rule: RateLimitRule,
  identifier: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<{ allowed: true; remaining: number } | Extract<RateLimitResult, { allowed: false }>> {
  const key = rateLimitKey(rule.scope, identifier);
  const expiredBefore = new Date(now.getTime() - rule.windowMs);
  const rows = await db.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "rate_limit_buckets" ("key", "count", "windowStart")
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limit_buckets"."windowStart" <= ${expiredBefore}
                     THEN 1 ELSE "rate_limit_buckets"."count" + 1 END,
      "windowStart" = ${now}
    WHERE "rate_limit_buckets"."windowStart" <= ${expiredBefore}
       OR "rate_limit_buckets"."count" < ${rule.limit}
    RETURNING "count"`;
  if (rows[0]) return { allowed: true, remaining: rule.limit - rows[0].count };
  const bucket = await db.rateLimitBucket.findUnique({ where: { key } });
  const until = (bucket?.windowStart.getTime() ?? now.getTime()) + rule.windowMs;
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((until - now.getTime()) / 1000)),
  };
}

/** Olvida los intentos contados por `reserveAttempt` (el último fue correcto). */
export async function clearAttempts(
  rule: RateLimitRule,
  identifier: string,
  db: Db = getPrisma(),
): Promise<void> {
  await db.rateLimitBucket.deleteMany({ where: { key: rateLimitKey(rule.scope, identifier) } });
}

/** Borra los contadores cuya ventana más larga ya terminó (para el cron diario, Fase 8). */
export async function purgeRateLimitBuckets(
  olderThanMs: number = 24 * 60 * 60 * 1000,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const { count } = await db.rateLimitBucket.deleteMany({
    where: { windowStart: { lt: new Date(now.getTime() - olderThanMs) } },
  });
  return count;
}

/** Límites de las Fases 3 a 17 (DECISIONS A16, A23, A26, A43, A45, A47 a A51, A53). */
export const RATE_LIMITS = {
  /** Pedir código: por IP. */
  otpRequestIp: { scope: "otp-request:ip", limit: 20, windowMs: 60 * 60 * 1000 },
  /** Reenvío: un código por correo cada 60 s (SDD §7.1). */
  otpRequestEmailCooldown: { scope: "otp-request:email-60s", limit: 1, windowMs: 60 * 1000 },
  /** Códigos por correo por hora. */
  otpRequestEmailHourly: { scope: "otp-request:email-1h", limit: 5, windowMs: 60 * 60 * 1000 },
  /** Confirmar código: por IP y por correo (además de los 5 intentos por código). */
  otpConfirmIp: { scope: "otp-confirm:ip", limit: 30, windowMs: 15 * 60 * 1000 },
  otpConfirmEmail: { scope: "otp-confirm:email", limit: 15, windowMs: 15 * 60 * 1000 },
  /** Crear transferencias: por IP. */
  transferCreateIp: { scope: "transfer-create:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  /** Crear o retomar un pago con tarjeta (Stripe Checkout): por IP (Fase 5, DECISIONS A26). */
  checkoutCreateIp: { scope: "checkout-create:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  /** Abrir el Stripe Customer Portal: por IP (Fase 7, DECISIONS A33). */
  portalIp: { scope: "portal:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  /** Confirmar una transferencia: por IP (además de los 5 PIN por enlace). */
  transferConfirmIp: { scope: "transfer-confirm:ip", limit: 20, windowMs: 15 * 60 * 1000 },
  /**
   * Inicio de sesión del panel (Fase 9, DECISIONS A43). Pedir el código: por IP y por correo (se
   * cuentan igual para cualquier correo, así la respuesta no revela cuál está autorizado).
   */
  panelCodeRequestIp: { scope: "panel-code-request:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  panelCodeRequestEmailCooldown: {
    scope: "panel-code-request:email-60s",
    limit: 1,
    windowMs: 60 * 1000,
  },
  panelCodeRequestEmailHourly: {
    scope: "panel-code-request:email-1h",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  /** Entrar con código y PIN: por IP y por correo (además de los 5 intentos por código). */
  panelLoginIp: { scope: "panel-login:ip", limit: 20, windowMs: 15 * 60 * 1000 },
  panelLoginEmail: { scope: "panel-login:email", limit: 10, windowMs: 15 * 60 * 1000 },
  /** Acciones dentro del panel con la sesión iniciada (p. ej. registrar una entrega): por IP. */
  panelActionIp: { scope: "panel-action:ip", limit: 120, windowMs: 15 * 60 * 1000 },
  /** Enviar o reenviar un plan en PDF: por IP (Fase 11, DECISIONS A45). */
  panelPlanEmailIp: { scope: "panel-plan-email:ip", limit: 40, windowMs: 15 * 60 * 1000 },
  /** PIN incorrectos seguidos al enviar un plan, en total: con 5, envíos bloqueados 15 minutos. */
  panelPlanEmailPin: { scope: "panel-plan-email:pin", limit: 5, windowMs: 15 * 60 * 1000 },
  /**
   * PIN incorrectos seguidos al confirmar una transferencia desde el panel, en total: con 5, se
   * bloquean las confirmaciones 15 minutos (Fase 14, DECISIONS A49).
   */
  panelTransferPin: { scope: "panel-transfer:pin", limit: 5, windowMs: 15 * 60 * 1000 },
  /**
   * Cambiar el correo de un cliente (Fase 15, DECISIONS A50). Pedir el código: por IP, porque se
   * manda a la dirección que se escriba, y por correo nuevo. El PIN, como en las otras acciones.
   */
  panelEmailChangeIp: { scope: "panel-email-change:ip", limit: 20, windowMs: 60 * 60 * 1000 },
  panelEmailChangeCooldown: {
    scope: "panel-email-change:email-60s",
    limit: 1,
    windowMs: 60 * 1000,
  },
  panelEmailChangeHourly: {
    scope: "panel-email-change:email-1h",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  panelEmailChangePin: { scope: "panel-email-change:pin", limit: 5, windowMs: 15 * 60 * 1000 },
  /** Mandarle a un cliente el enlace de sus pruebas: por cliente (Fase 13, DECISIONS A48). */
  panelTestsEmailCustomer: {
    scope: "panel-tests-email:customer",
    limit: 5,
    windowMs: 60 * 60 * 1000,
  },
  /** Guardar o enviar las pruebas iniciales: por IP (Fase 12, DECISIONS A47). */
  initialTestsIp: { scope: "initial-tests:ip", limit: 60, windowMs: 15 * 60 * 1000 },
  /** Enviarlas o corregirlas: por enlace, porque cada vez le llega un correo a Ferro. */
  initialTestsSubmitLink: {
    scope: "initial-tests-submit:link",
    limit: 10,
    windowMs: 60 * 60 * 1000,
  },
  /** Dejar de recibir los recordatorios de renovación: por IP (Fase 16, DECISIONS A51). */
  renewalOptOutIp: { scope: "renewal-opt-out:ip", limit: 30, windowMs: 15 * 60 * 1000 },
  /** Entrar o salir de la lista de espera y usar el enlace de un lugar: por IP (Fase 17, A53). */
  waitlistIp: { scope: "waitlist:ip", limit: 30, windowMs: 15 * 60 * 1000 },
  /** Invitar amigos desde el panel, porque cada vez sale un correo a la dirección escrita. */
  panelInviteIp: { scope: "panel-invite:ip", limit: 20, windowMs: 60 * 60 * 1000 },
  /** PIN incorrectos seguidos al cambiar el cupo: con 5, se bloquea 15 minutos. */
  panelQuotaPin: { scope: "panel-quota:pin", limit: 5, windowMs: 15 * 60 * 1000 },
} as const satisfies Record<string, RateLimitRule>;
