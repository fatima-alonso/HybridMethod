import type { AuthSession } from "@/generated/prisma/client";
import { generateToken, hashToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";

import type { RequestContext } from "./transfer.service";

/**
 * Sesiones iniciadas (Fase 9, DECISIONS A43, SDD §9.7). Pieza genérica: no sabe quién inicia
 * sesión ni cómo; `subject` lo dice (hoy solo el panel de Ferro, `panel:ferro`). Si algún día se
 * decide un inicio de sesión de clientes (hoy fuera de alcance), usa esto con otro `subject`.
 *
 * - Token de 32 bytes aleatorios criptográficamente seguros; solo se guarda su SHA-256.
 * - Vence a los `ttlMs` desde que se crea (sin renovarse con el uso).
 * - Cerrar una sesión o todas las de un `subject` marca `revokedAt`: el token deja de valer al
 *   momento, aunque la cookie siga en el navegador.
 */

/** Longitud de un token emitido aquí (32 bytes en base64url). */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Cada cuánto se actualiza `lastSeenAt` (para no escribir en la BD en cada solicitud). */
const LAST_SEEN_RESOLUTION_MS = 5 * 60 * 1000;

const MAX_USER_AGENT = 512;

export type CreatedSession = { token: string; session: AuthSession };

export async function createSession(
  input: { subject: string; ttlMs: number },
  context: RequestContext = {},
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<CreatedSession> {
  const token = generateToken();
  const session = await db.authSession.create({
    data: {
      subject: input.subject,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + input.ttlMs),
      lastSeenAt: now,
      ip: context.ip ?? null,
      userAgent: context.userAgent?.slice(0, MAX_USER_AGENT) ?? null,
      createdAt: now,
    },
  });
  return { token, session };
}

/**
 * La sesión del token si existe, es de `subject`, no se cerró y no venció; si no, `null`. Un
 * token con otro formato (cookie alterada) ni siquiera se busca.
 */
export async function validateSession(
  subject: string,
  token: string | undefined | null,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<AuthSession | null> {
  if (!token || !TOKEN_PATTERN.test(token)) return null;
  const session = await db.authSession.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.subject !== subject) return null;
  if (session.revokedAt || session.expiresAt.getTime() <= now.getTime()) return null;

  if (
    !session.lastSeenAt ||
    now.getTime() - session.lastSeenAt.getTime() > LAST_SEEN_RESOLUTION_MS
  ) {
    await db.authSession.update({ where: { id: session.id }, data: { lastSeenAt: now } });
  }
  return session;
}

/** Cierra la sesión del token (si existe y sigue abierta). Devuelve la sesión cerrada o `null`. */
export async function revokeSession(
  subject: string,
  token: string | undefined | null,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<AuthSession | null> {
  if (!token || !TOKEN_PATTERN.test(token)) return null;
  const session = await db.authSession.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.subject !== subject || session.revokedAt) return null;
  return db.authSession.update({ where: { id: session.id }, data: { revokedAt: now } });
}

/** Cierra todas las sesiones abiertas de `subject`. Devuelve cuántas cerró. */
export async function revokeAllSessions(
  subject: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const { count } = await db.authSession.updateMany({
    where: { subject, revokedAt: null, expiresAt: { gt: now } },
    data: { revokedAt: now },
  });
  return count;
}

/** Cuánto se guardan las sesiones después de vencer o cerrarse (para revisar un problema). */
export const SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Borra las sesiones vencidas o cerradas hace más de 30 días (cron diario). */
export async function purgeOldSessions(
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<number> {
  const before = new Date(now.getTime() - SESSION_RETENTION_MS);
  const { count } = await db.authSession.deleteMany({
    where: { OR: [{ expiresAt: { lt: before } }, { revokedAt: { lt: before } }] },
  });
  return count;
}
