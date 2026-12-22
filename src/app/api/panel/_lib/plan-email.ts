import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { PANEL_API_MESSAGES } from "@/content/panel";
import { getClientIp, getUserAgent, jsonError, rateLimited, validateBody } from "@/lib/http";
import { consumeRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import type { PlanFile, SendPlanResult } from "@/services/plan-email.service";
import type { RequestContext } from "@/services/transfer.service";
import { isPdf, MAX_PLAN_FILE_BYTES, planFileName } from "@/utils/plan-file";

import { deliveryErrorResponse } from "./deliveries";
import { requirePanelSession } from "./session";

/** Lo que puede ocupar el formulario además del PDF (datos, mensaje y separadores). */
const FORM_OVERHEAD_BYTES = 64 * 1024;

type Parsed<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

/**
 * Lo común a las rutas que envían el plan (Fase 11, SDD §7.9): `multipart/form-data` con `data`
 * (JSON) y `file` (PDF). Es la única excepción a "solo JSON" (en base64 el PDF no cabría en el
 * límite de Vercel), así que exige el encabezado `X-HM-Panel`: otro sitio no puede mandarlo sin una
 * verificación previa CORS, que la app no permite.
 */
export async function handlePlanEmailRequest<Schema extends z.ZodType>(
  request: NextRequest,
  options: { schema: Schema; scope: string; notFoundMessage: string },
  action: (
    body: z.output<Schema> & { file: PlanFile },
    context: RequestContext,
  ) => Promise<SendPlanResult>,
): Promise<{ response: NextResponse } | { result: SendPlanResult }> {
  try {
    const ip = getClientIp(request);
    const limit = await consumeRateLimit(RATE_LIMITS.panelPlanEmailIp, ip);
    if (!limit.allowed) return { response: rateLimited(limit.retryAfterSeconds) };

    const auth = await requirePanelSession(request);
    if (!auth.ok) return auth;

    const form = await readForm(request);
    if (!form.ok) return form;
    const body = validateBody(form.data.data, options.schema);
    if (!body.ok) return body;
    const file = await readPlanFile(form.data.file);
    if (!file.ok) return file;

    const result = await action(
      { ...(body.data as z.output<Schema> & object), file: file.data },
      { ip, userAgent: getUserAgent(request) },
    );
    return { result };
  } catch (error) {
    return { response: deliveryErrorResponse(error, options) };
  }
}

async function readForm(
  request: NextRequest,
): Promise<Parsed<{ data: unknown; file: FormDataEntryValue | null }>> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data") || !request.headers.has("x-hm-panel")) {
    return {
      ok: false,
      response: jsonError(415, "unsupported_media_type", "Se esperaba el formulario del panel."),
    };
  }
  // Antes de leer el cuerpo: uno enorme no llega a la memoria.
  if (Number(request.headers.get("content-length")) > MAX_PLAN_FILE_BYTES + FORM_OVERHEAD_BYTES) {
    return { ok: false, response: fileTooLarge() };
  }
  try {
    const form = await request.formData();
    return {
      ok: true,
      data: { data: JSON.parse(String(form.get("data"))) as unknown, file: form.get("file") },
    };
  } catch {
    return {
      ok: false,
      response: jsonError(400, "invalid_input", "No se pudo leer el formulario."),
    };
  }
}

async function readPlanFile(file: FormDataEntryValue | null): Promise<Parsed<PlanFile>> {
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, response: jsonError(400, "invalid_file", PANEL_API_MESSAGES.fileMissing) };
  }
  if (file.size > MAX_PLAN_FILE_BYTES) return { ok: false, response: fileTooLarge() };
  const content = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(content)) {
    return { ok: false, response: jsonError(422, "invalid_file", PANEL_API_MESSAGES.fileNotPdf) };
  }
  return { ok: true, data: { name: planFileName(file.name), content } };
}

function fileTooLarge(): NextResponse {
  return jsonError(413, "file_too_large", PANEL_API_MESSAGES.fileTooLarge);
}
