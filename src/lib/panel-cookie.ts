import { getConfig } from "@/lib/config";
import {
  clearedSessionCookieOptions,
  sessionCookieName,
  sessionCookieOptions,
  type SessionCookieOptions,
} from "@/lib/session-cookie";

/**
 * Cookie de la sesión del panel de Ferro (Fase 9, DECISIONS B20 a, A43): `__Host-hm_panel` en
 * producción, 14 días, `httpOnly`, `Secure` y `SameSite=Lax` (pieza genérica `session-cookie`).
 */

/** Sesión de 14 días en el dispositivo de Ferro (DECISIONS B20 a). */
export const PANEL_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const PANEL_COOKIE_BASE = "hm_panel";

export function panelCookieName(isProduction = getConfig().isProduction): string {
  return sessionCookieName(PANEL_COOKIE_BASE, isProduction);
}

export function panelCookieOptions(isProduction = getConfig().isProduction): SessionCookieOptions {
  return sessionCookieOptions(PANEL_SESSION_TTL_MS, isProduction);
}

export function clearedPanelCookieOptions(
  isProduction = getConfig().isProduction,
): SessionCookieOptions {
  return clearedSessionCookieOptions(isProduction);
}
