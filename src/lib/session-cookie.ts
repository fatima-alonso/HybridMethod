import { getConfig } from "@/lib/config";

/**
 * Cookie de una sesión iniciada (Fase 9, DECISIONS A43, SDD §9.7). Pieza genérica: cada inicio
 * de sesión elige su nombre base y su duración.
 *
 * - En producción el nombre lleva el prefijo `__Host-` (exige `Secure`, `Path=/` y ningún
 *   `Domain`); en desarrollo no, porque `http://localhost` no es seguro.
 * - `httpOnly` (el JavaScript de la página no la lee), `SameSite=Lax` y `Secure` en producción.
 * - La cookie solo lleva el token; la sesión vive en la BD (`AuthSession`) con el hash.
 */

export function sessionCookieName(base: string, isProduction = getConfig().isProduction): string {
  return isProduction ? `__Host-${base}` : base;
}

export type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};

export function sessionCookieOptions(
  ttlMs: number,
  isProduction = getConfig().isProduction,
): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(ttlMs / 1000),
  };
}

/** Opciones para borrar la cookie (mismo nombre, ruta y atributos, `maxAge: 0`). */
export function clearedSessionCookieOptions(
  isProduction = getConfig().isProduction,
): SessionCookieOptions {
  return sessionCookieOptions(0, isProduction);
}
