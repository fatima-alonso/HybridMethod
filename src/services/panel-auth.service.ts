import type { AuthSession } from "@/generated/prisma/client";
import { verifyApprovalPin } from "@/lib/approval-pin";
import { getConfig } from "@/lib/config";
import { PANEL_SESSION_TTL_MS } from "@/lib/panel-cookie";
import { getPrisma, type Db } from "@/lib/prisma";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/validations";

import { recordAudit } from "./audit.service";
import { sendPanelLoginCodeEmail } from "./email.service";
import { issueOneTimeCode, verifyOneTimeCode } from "./one-time-code.service";
import {
  createSession,
  revokeAllSessions,
  revokeSession,
  validateSession,
  type CreatedSession,
} from "./session.service";
import type { RequestContext } from "./transfer.service";

/**
 * Inicio de sesión del panel de Ferro (Fase 9, DECISIONS B20 a, A43, SDD §7.9, §9.7). Lo único
 * propio de Ferro está aquí: el correo autorizado (`PANEL_LOGIN_EMAIL`), su PIN
 * (`FERRO_APPROVAL_PIN_HASH`) y la bitácora `admin.*`. El código de un solo uso y la sesión son las
 * piezas genéricas `one-time-code.service` y `session.service`.
 *
 * 1. `requestPanelLoginCode`: cualquier correo recibe la misma respuesta; solo el autorizado
 *    recibe un código (propósito `panel_login`).
 * 2. `confirmPanelLogin`: correo + código + PIN. El PIN se comprueba dentro del mismo intento del
 *    código (5 intentos por código entre los dos). Si todo es correcto, abre una sesión de 14 días.
 */

/** De quién son las sesiones del panel (`AuthSession.subject`). */
export const PANEL_SESSION_SUBJECT = "panel:ferro";

/** El correo autorizado, normalizado, o `undefined` si el panel no está configurado. */
export function panelLoginEmail(): string | undefined {
  return getConfig().PANEL_LOGIN_EMAIL;
}

function isAuthorizedEmail(email: string, authorized = panelLoginEmail()): boolean {
  return Boolean(authorized) && normalizeEmail(email) === authorized;
}

export type RequestPanelCodeResult =
  { status: "sent" } | { status: "rate_limited"; retryAfterSeconds: number };

/**
 * Pide un código para entrar. Los límites por correo se cuentan igual para cualquier correo y la
 * respuesta es la misma: no revela cuál es el autorizado. Lanza `EmailDeliveryError` si el correo
 * de Ferro no se pudo enviar.
 */
export async function requestPanelLoginCode(
  rawEmail: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<RequestPanelCodeResult> {
  const email = normalizeEmail(rawEmail);
  const authorized = isAuthorizedEmail(email);
  if (!authorized) {
    if (!panelLoginEmail()) {
      console.warn("[panel] PANEL_LOGIN_EMAIL no está configurada: nadie puede entrar al panel.");
    }
    // Se cuentan los mismos límites que con el correo autorizado, sin guardar ningún código.
    const issued = await countCodeRequest(email, db, now);
    return issued ?? { status: "sent" };
  }

  const issued = await issueOneTimeCode(
    { email, purpose: "panel_login", limits: panelCodeLimits() },
    db,
    now,
  );
  if (issued.status === "rate_limited") return issued;
  await sendPanelLoginCodeEmail({
    to: issued.email,
    code: issued.code,
    expiresInMinutes: issued.expiresInMinutes,
  });
  return { status: "sent" };
}

function panelCodeLimits() {
  return {
    cooldown: RATE_LIMITS.panelCodeRequestEmailCooldown,
    hourly: RATE_LIMITS.panelCodeRequestEmailHourly,
  };
}

async function countCodeRequest(
  email: string,
  db: Db,
  now: Date,
): Promise<RequestPanelCodeResult | null> {
  const limits = panelCodeLimits();
  for (const rule of [limits.cooldown, limits.hourly]) {
    const result = await consumeRateLimit(rule, email, db, now);
    if (!result.allowed)
      return { status: "rate_limited", retryAfterSeconds: result.retryAfterSeconds };
  }
  return null;
}

export type PanelLoginFailure = "invalid" | "expired" | "too_many_attempts" | "unauthorized_email";

export type ConfirmPanelLoginResult =
  | { status: "signed_in"; token: string; session: AuthSession }
  /**
   * Correo, código o PIN incorrectos, o el código venció. La ruta responde lo mismo en todos los
   * casos (no dice cuál falló ni si el correo es el autorizado).
   */
  | { status: "failed"; reason: PanelLoginFailure };

/**
 * Entra al panel con correo + código + PIN. Todo intento fallido queda en la bitácora
 * (`admin.login_failed`, con el motivo y sin el correo); el correcto, como `admin.login`.
 * Lanza `ApprovalPinNotConfiguredError` si falta `FERRO_APPROVAL_PIN_HASH` (solo en desarrollo).
 */
export async function confirmPanelLogin(
  input: { email: string; code: string; pin: string },
  context: RequestContext = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<ConfirmPanelLoginResult> {
  const fail = async (reason: PanelLoginFailure): Promise<ConfirmPanelLoginResult> => {
    await recordAudit(
      {
        action: "admin.login_failed",
        actor: "system",
        entityType: "Panel",
        entityId: "login",
        ip: context.ip,
        userAgent: context.userAgent,
        metadata: { reason },
      },
      db,
    );
    return { status: "failed", reason };
  };

  if (!isAuthorizedEmail(input.email)) return fail("unauthorized_email");

  // Sin el hash del PIN no se gasta el código: se avisa antes de comparar nada.
  if (!pinHash) await verifyApprovalPin(input.pin, pinHash);

  const verified = await verifyOneTimeCode(
    {
      email: input.email,
      purpose: "panel_login",
      code: input.code,
      secondFactor: () => verifyApprovalPin(input.pin, pinHash),
    },
    db,
    now,
  );
  if (verified.status !== "verified") return fail(verified.status);

  const created: CreatedSession = await createSession(
    { subject: PANEL_SESSION_SUBJECT, ttlMs: PANEL_SESSION_TTL_MS },
    context,
    db,
    now,
  );
  await recordAudit(
    {
      action: "admin.login",
      actor: "ferro",
      entityType: "AuthSession",
      entityId: created.session.id,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { expiresAt: created.session.expiresAt.toISOString() },
    },
    db,
  );
  return { status: "signed_in", ...created };
}

/** Sesión del panel del token de la cookie, o `null` si no hay una válida. */
export function getPanelSession(
  token: string | undefined | null,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<AuthSession | null> {
  return validateSession(PANEL_SESSION_SUBJECT, token, db, now);
}

/** Cierra la sesión de este dispositivo. */
export async function logoutPanel(
  token: string | undefined | null,
  context: RequestContext = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const session = await revokeSession(PANEL_SESSION_SUBJECT, token, db, now);
  if (!session) return;
  await recordAudit(
    {
      action: "admin.logout",
      actor: "ferro",
      entityType: "AuthSession",
      entityId: session.id,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { scope: "this_device" },
    },
    db,
  );
}

/** Cierra todas las sesiones del panel (en todos los dispositivos). Devuelve cuántas cerró. */
export async function logoutAllPanelSessions(
  current: AuthSession,
  context: RequestContext = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const closed = await revokeAllSessions(PANEL_SESSION_SUBJECT, db, now);
  await recordAudit(
    {
      action: "admin.logout",
      actor: "ferro",
      entityType: "AuthSession",
      entityId: current.id,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { scope: "all_devices", closed },
    },
    db,
  );
  return closed;
}
