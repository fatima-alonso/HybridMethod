import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";

import { DatabaseNotConfiguredError } from "@/lib/prisma";
import {
  readVerificationSessionToken,
  verificationCookieName,
  type VerificationSession,
} from "@/lib/verification-session";

/**
 * Utilidades de los Route Handlers (SDD §7, §10). Las respuestas de la API nunca se guardan en
 * caché y los errores no exponen detalles internos.
 */

export type ApiErrorCode =
  | "invalid_input"
  | "unsupported_media_type"
  | "rate_limited"
  | "verification_required"
  | "invalid_code"
  | "code_expired"
  | "too_many_attempts"
  | "program_unavailable"
  | "email_failed"
  | "email_in_use"
  | "invalid_email"
  | "stripe_failed"
  | "invalid_pin"
  | "link_unavailable"
  | "contract_not_pending"
  | "not_found"
  | "pending_contract_exists"
  | "subscription_active"
  | "active_period"
  | "invalid_date"
  | "stale_block"
  | "stale_transfer"
  | "missing_duration"
  | "invalid_file"
  | "file_too_large"
  | "pin_locked"
  | "plan_delivered"
  | "already_submitted"
  | "no_current_month"
  | "service_unavailable"
  | "payments_unavailable"
  | "invalid_signature"
  | "payment_in_progress"
  | "subscription_not_found"
  | "portal_unavailable"
  | "session_required"
  | "invalid_login"
  | "no_place"
  | "already_has_place"
  | "offer_unavailable"
  | "stale_waitlist"
  | "quota_full"
  | "cannot_invite"
  | "saved_data_missing"
  | "internal_error";

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonOk<T extends Record<string, unknown>>(body: T, status = 200): NextResponse {
  return NextResponse.json({ success: true, ...body }, { status, headers: NO_STORE });
}

export function jsonError(
  status: number,
  error: ApiErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { success: false, error, message, ...extra },
    { status, headers: { ...NO_STORE, ...headers } },
  );
}

export function rateLimited(retryAfterSeconds: number): NextResponse {
  return jsonError(
    429,
    "rate_limited",
    "Demasiados intentos. Espera un momento y vuelve a intentarlo.",
    { retryAfterSeconds },
    { "Retry-After": String(retryAfterSeconds) },
  );
}

/** IP del cliente según el proxy de Vercel (primer valor de `x-forwarded-for`). */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function getUserAgent(request: NextRequest): string | null {
  return request.headers.get("user-agent");
}

type ParsedBody<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

/**
 * `415` si la solicitud no es `application/json`, o `null`. Un formulario HTML de otro sitio no
 * puede mandar ese tipo sin una verificación previa CORS (que la app no permite): es una defensa
 * contra CSRF además de la cookie `SameSite=Lax`. También la usan las rutas `POST` sin body.
 */
export function requireJsonContentType(request: NextRequest): NextResponse | null {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().startsWith("application/json")) return null;
  return jsonError(415, "unsupported_media_type", "Se esperaba JSON.");
}

/**
 * Lee y valida un body JSON con Zod. Exigir `application/json` también evita que un formulario
 * HTML de otro sitio pueda enviar la solicitud sin una verificación previa CORS.
 */
export async function parseJsonBody<S extends z.ZodType>(
  request: NextRequest,
  schema: S,
): Promise<ParsedBody<z.output<S>>> {
  const body = await readJson(request);
  return body.ok ? validateBody(body.data, schema) : body;
}

/** Lee el JSON sin validarlo, para elegir después el esquema. */
export async function readJson(request: NextRequest): Promise<ParsedBody<unknown>> {
  const notJson = requireJsonContentType(request);
  if (notJson) return { ok: false, response: notJson };
  try {
    return { ok: true, data: await request.json() };
  } catch {
    return { ok: false, response: jsonError(400, "invalid_input", "El cuerpo no es JSON válido.") };
  }
}

/** Valida datos ya leídos con Zod; si no pasan, `400 invalid_input` con los errores por campo. */
export function validateBody<S extends z.ZodType>(
  raw: unknown,
  schema: S,
): ParsedBody<z.output<S>> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.map(String).join(".") || "_";
      fields[key] ??= issue.message;
    }
    return {
      ok: false,
      response: jsonError(400, "invalid_input", "Revisa los datos enviados.", { fields }),
    };
  }
  return { ok: true, data: result.data };
}

/** Sesión de verificación de la cookie, o `null` si falta, es inválida o expiró. */
export function getVerificationSession(request: NextRequest): VerificationSession | null {
  return readVerificationSessionToken(request.cookies.get(verificationCookieName())?.value);
}

/** Respuesta para errores no esperados: se registra el tipo, nunca el detalle al cliente. */
export function unexpectedError(scope: string, error: unknown): NextResponse {
  if (error instanceof DatabaseNotConfiguredError) {
    return jsonError(503, "service_unavailable", "El servicio no está disponible por ahora.");
  }
  console.error(`[${scope}] Error inesperado:`, error instanceof Error ? error.name : error);
  return jsonError(500, "internal_error", "Ocurrió un error. Intenta de nuevo en unos minutos.");
}
