/**
 * Plantillas de correo (SDD §6.2). Cada una devuelve asunto, HTML y texto plano.
 *
 * HTML simple con tablas y estilos en línea (compatibles con los clientes de correo) y la
 * paleta de la marca. Todo valor que viene del usuario se escapa.
 */

import type { RenewalReminderKind } from "@/generated/prisma/client";
import { FRIEND_STEPS } from "@/content/places";
import { SUBSCRIPTION_PAYMENT_ATTEMPTS } from "@/lib/stripe-constants";

export type EmailContent = { subject: string; html: string; text: string };

/** Reintentos que quedan después del primer cobro fallido (DECISIONS A32). */
const RETRY_DAYS = SUBSCRIPTION_PAYMENT_ATTEMPTS - 1;

const COLORS = { ink: "#111111", bone: "#F5F3EE", volt: "#FF6A00", muted: "#5C5A55" };

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Estructura común. `body` y `footer` (una línea más al pie) ya deben venir escapados. */
function layout(title: string, body: string, footer = ""): string {
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.bone};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bone};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-top:6px solid ${COLORS.volt};font-family:Arial,Helvetica,sans-serif;color:${COLORS.ink};">
<tr><td style="background:${COLORS.ink};padding:20px 28px;color:${COLORS.bone};font-size:18px;font-weight:800;letter-spacing:2px;">THE HYBRID METHOD</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.5;">${body}</td></tr>
<tr><td style="padding:16px 28px;color:${COLORS.muted};font-size:12px;border-top:1px solid #e5e2db;">THE HYBRID METHOD · by Ferro Fits${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function rows(items: ReadonlyArray<readonly [string, string]>): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:16px 0;border-collapse:collapse;">${items
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:${COLORS.muted};white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:bold;">${escapeHtml(value)}</td></tr>`,
    )
    .join("")}</table>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${escapeHtml(href)}" style="display:inline-block;background:${COLORS.volt};color:${COLORS.ink};padding:14px 24px;font-weight:800;text-decoration:none;text-transform:uppercase;letter-spacing:1px;">${escapeHtml(label)}</a></p>`;
}

/** Botón secundario (contorno negro), para no competir con la acción principal en naranja. */
function outlineButton(href: string, label: string): string {
  return `<p style="margin:16px 0 0;"><a href="${escapeHtml(href)}" style="display:inline-block;border:2px solid ${COLORS.ink};color:${COLORS.ink};padding:12px 22px;font-weight:800;text-decoration:none;text-transform:uppercase;letter-spacing:1px;">${escapeHtml(label)}</a></p>`;
}

// ─── Descuentos (Fase 7B, DECISIONS A34) ────────────────────────────────────

/** Cupón de Stripe aplicado a un cobro, con los importes ya formateados. */
export type EmailDiscount = {
  /** Precio antes del descuento. */
  listAmount: string;
  /** Monto descontado. */
  discount: string;
  /** Código que escribió el cliente, si se conoce. */
  promotionCode: string | null;
  /** El cobro quedó en $0 (cortesía). */
  courtesy: boolean;
};

export const COURTESY_LABEL = "Cortesía (sin costo)";

/** Filas del importe: sin cupón, solo "Importe"; con cupón, precio, descuento y lo que se cobró. */
function amountRows(
  amount: string,
  discount: EmailDiscount | null | undefined,
): Array<readonly [string, string]> {
  if (!discount) return [["Importe", amount]];
  const code = discount.promotionCode ? ` (código ${discount.promotionCode})` : "";
  return [
    ["Precio", discount.listAmount],
    ["Descuento", `−${discount.discount}${code}`],
    ["Importe", discount.courtesy ? COURTESY_LABEL : amount],
  ];
}

// ─── Verification Code (cliente) ────────────────────────────────────────────

export function verificationCodeEmail(input: {
  code: string;
  expiresInMinutes: number;
}): EmailContent {
  const subject = "Tu código de verificación · THE HYBRID METHOD";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Verifica tu correo</h1>
<p style="margin:0 0 16px;">Escribe este código en la página para continuar:</p>
<p style="margin:0 0 16px;font-size:36px;font-weight:800;letter-spacing:10px;font-family:'Courier New',monospace;">${escapeHtml(input.code)}</p>
<p style="margin:0 0 8px;">Vence en ${input.expiresInMinutes} minutos y solo se puede usar una vez.</p>
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Si no pediste este código, ignora este correo. Nadie de THE HYBRID METHOD te lo va a pedir.</p>`,
  );
  const text = [
    "Verifica tu correo",
    "",
    `Tu código: ${input.code}`,
    "",
    `Vence en ${input.expiresInMinutes} minutos y solo se puede usar una vez.`,
    "Si no pediste este código, ignora este correo.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Panel Login Code (Ferro, Fase 9) ───────────────────────────────────────

export function panelLoginCodeEmail(input: {
  code: string;
  expiresInMinutes: number;
}): EmailContent {
  const subject = "Tu código para entrar al panel · THE HYBRID METHOD";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Entrar al panel</h1>
<p style="margin:0 0 16px;">Escribe este código junto con tu PIN:</p>
<p style="margin:0 0 16px;font-size:36px;font-weight:800;letter-spacing:10px;font-family:'Courier New',monospace;">${escapeHtml(input.code)}</p>
<p style="margin:0 0 8px;">Vence en ${input.expiresInMinutes} minutos y solo se puede usar una vez.</p>
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Si no fuiste tú, no hagas nada: sin tu PIN nadie puede entrar. Si te llegan códigos que no pediste, cambia tu PIN y cierra todas las sesiones desde el panel.</p>`,
  );
  const text = [
    "Entrar al panel",
    "",
    `Tu código: ${input.code}`,
    "",
    `Vence en ${input.expiresInMinutes} minutos y solo se puede usar una vez. Escríbelo junto con tu PIN.`,
    "Si no fuiste tú, no hagas nada: sin tu PIN nadie puede entrar.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Email Change Code (correo nuevo del cliente, Fase 15) ──────────────────

/** No lleva el nombre ni otros datos del cliente: el correo pudo escribirse mal y ser de otra persona. */
export function emailChangeCodeEmail(input: {
  code: string;
  expiresInMinutes: number;
}): EmailContent {
  const subject = "Confirma tu correo nuevo · THE HYBRID METHOD";
  const intro =
    "Pediste usar este correo en THE HYBRID METHOD. Para confirmar que es tuyo, mándale este código a Ferro por WhatsApp:";
  const expiry = `Vence en ${input.expiresInMinutes} minutos y solo se puede usar una vez.`;
  const ignore = "Si no pediste este cambio, ignora este correo y no compartas el código.";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Confirma tu correo nuevo</h1>
<p style="margin:0 0 16px;">${intro}</p>
<p style="margin:0 0 16px;font-size:36px;font-weight:800;letter-spacing:10px;font-family:'Courier New',monospace;">${escapeHtml(input.code)}</p>
<p style="margin:0 0 8px;">${expiry}</p>
<p style="margin:0;color:${COLORS.muted};font-size:14px;">${ignore}</p>`,
  );
  const text = [
    "Confirma tu correo nuevo",
    "",
    intro,
    "",
    `Tu código: ${input.code}`,
    "",
    expiry,
    ignore,
  ].join("\n");
  return { subject, html, text };
}

// ─── Transfer Pending (Ferro) ───────────────────────────────────────────────

export type TransferPendingEmailInput = {
  reference: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  programName: string;
  /** Importe ya formateado (p. ej. "$1,200 MXN"). */
  amount: string;
  /** Transferencias por confirmar en el panel (Fase 14, DECISIONS A49). */
  panelUrl: string;
};

export function transferPendingEmail(input: TransferPendingEmailInput): EmailContent {
  const subject = `Nueva transferencia pendiente · ${input.reference}`;
  const details = [
    ["Referencia", input.reference],
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["WhatsApp", input.customerWhatsapp],
    ["Programa", input.programName],
    ["Importe", input.amount],
    ["Método", "Transferencia bancaria"],
  ] as const;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Nueva contratación por transferencia</h1>
<p style="margin:0;">El cliente verificó su correo y eligió pagar por transferencia. Te escribirá por WhatsApp para pedirte los datos bancarios.</p>
${rows(details)}
<p style="margin:0;">Cuando veas el pago en tu banco, confírmalo en tu panel con tu PIN:</p>
${button(input.panelUrl, "Ver en el panel")}
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Abrir el panel no confirma nada: la confirmación solo ocurre con tu PIN.</p>`,
  );
  const text = [
    "Nueva contratación por transferencia",
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    "Cuando veas el pago en tu banco, confírmalo en tu panel con tu PIN:",
    input.panelUrl,
    "",
    "Abrir el panel no confirma nada: la confirmación solo ocurre con tu PIN.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Daily Summary (Ferro, Fase 14) ─────────────────────────────────────────

export type DailySummaryEmailInput = {
  /** Clientes que necesitan plan. */
  needPlan: number;
  /** Clientes que no han enviado sus pruebas iniciales. */
  waitingTests: number;
  pendingTransfers: number;
  /** Fecha ya formateada. */
  date: string;
  panelUrl: string;
};

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Lo pendiente del día (DECISIONS B20 d, A49): solo cantidades y un enlace al panel. */
export function dailySummaryEmail(input: DailySummaryEmailInput): EmailContent {
  const { needPlan, waitingTests, pendingTransfers } = input;
  const subject = `Pendientes de hoy · ${input.date}`;
  const lines = [
    needPlan > 0 ? counted(needPlan, "cliente necesita plan", "clientes necesitan plan") : null,
    waitingTests > 0
      ? counted(
          waitingTests,
          "cliente no ha enviado sus pruebas iniciales",
          "clientes no han enviado sus pruebas iniciales",
        )
      : null,
    pendingTransfers > 0
      ? counted(pendingTransfers, "transferencia por confirmar", "transferencias por confirmar")
      : null,
  ].filter((line) => line !== null);
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Tus pendientes de hoy</h1>
<ul style="margin:0;padding:0 0 0 20px;">${lines
      .map((line) => `<li style="margin:0 0 8px;">${escapeHtml(line)}</li>`)
      .join("")}</ul>
${button(input.panelUrl, "Abrir el panel")}`,
  );
  const text = [
    "Tus pendientes de hoy",
    "",
    ...lines.map((line) => `- ${line}`),
    "",
    `Abrir el panel: ${input.panelUrl}`,
  ].join("\n");
  return { subject, html, text };
}

// ─── Transfer Confirmed (cliente) ───────────────────────────────────────────

export type TransferConfirmedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Importe ya formateado. */
  amount: string;
  /** Fechas ya formateadas. */
  serviceStart: string;
  serviceEnd: string;
};

export function transferConfirmedEmail(input: TransferConfirmedEmailInput): EmailContent {
  const subject = `Recibimos tu pago · ${input.reference}`;
  const details = [
    ["Referencia", input.reference],
    ["Programa", input.programName],
    ["Importe", input.amount],
    ["Método", "Transferencia bancaria"],
    ["Vigencia", `Del ${input.serviceStart} al ${input.serviceEnd}`],
  ] as const;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Pago confirmado</h1>
<p style="margin:0;">Hola ${escapeHtml(input.customerName)}, Ferro confirmó tu transferencia. Tu plan ya está activo.</p>
${rows(details)}
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Guarda este correo como comprobante de tu pago.</p>`,
  );
  const text = [
    "Pago confirmado",
    "",
    `Hola ${input.customerName}, Ferro confirmó tu transferencia. Tu plan ya está activo.`,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    "Guarda este correo como comprobante de tu pago.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Welcome (cliente) ──────────────────────────────────────────────────────

/** Plazo de entrega del plan (RN-07, SDD §6.2, DECISIONS A19, A48): depende de si se piden pruebas. */
const PLAN_DELIVERY_NOTICE = {
  fromPayment:
    "Ferro te entregará tu plan en 3 a 5 días hábiles a partir de la confirmación de tu pago.",
  fromTests:
    "Ferro te entregará tu plan en 3 a 5 días hábiles a partir de que envíes los resultados de tus pruebas.",
} as const;

/** Enlace personal del cliente a sus pruebas iniciales (Fase 13, DECISIONS A48). */
export type TestsInvite = {
  url: string;
  /** Vencimiento del enlace, ya formateado. */
  expiresOn: string;
  /** La guía del programa va adjunta. */
  hasGuide: boolean;
};

const TESTS_BUTTON = "Registrar mis pruebas";

function testsSteps(tests: TestsInvite, programName: string): string[] {
  return [
    tests.hasGuide
      ? `Haz las pruebas iniciales de ${programName}. La guía en PDF adjunta explica cada una.`
      : `Haz las pruebas iniciales de ${programName}.`,
    `Registra tus resultados con el botón «${TESTS_BUTTON}». Puedes guardar tu avance y terminar después.`,
    "Con tus resultados, Ferro prepara tu plan.",
  ];
}

const testsLinkNote = (tests: TestsInvite) =>
  `El enlace es personal, no lo compartas. Funciona hasta el ${tests.expiresOn}.`;

function testsHtml(tests: TestsInvite, programName: string): string {
  const steps = testsSteps(tests, programName)
    .map((step) => `<li style="margin:0 0 8px;">${escapeHtml(step)}</li>`)
    .join("");
  return `<ol style="margin:0;padding:0 0 0 22px;">${steps}</ol>
${button(tests.url, TESTS_BUTTON)}
<p style="margin:0 0 16px;color:${COLORS.muted};font-size:14px;">${escapeHtml(testsLinkNote(tests))}</p>`;
}

function testsText(tests: TestsInvite, programName: string): string[] {
  return [
    ...testsSteps(tests, programName).map((step, index) => `${index + 1}. ${step}`),
    "",
    `${TESTS_BUTTON}:`,
    tests.url,
    testsLinkNote(tests),
  ];
}

export type WelcomeEmailInput = {
  customerName: string;
  programName: string;
  serviceStart: string;
  serviceEnd: string;
  /** Enlace `wa.me` con Ferro, o `null` si todavía no está configurado. */
  whatsappUrl: string | null;
  /** Invitación al grupo de WhatsApp de la comunidad HM (DECISIONS A42), o `null` si no hay. */
  communityUrl?: string | null;
  /** Pruebas iniciales, o `null` si en este pago no se piden (DECISIONS A48). */
  tests?: TestsInvite | null;
};

const COMMUNITY_INVITE = "Únete también al grupo de WhatsApp de la comunidad HM.";
const COMMUNITY_BUTTON = "Unirme a la comunidad HM";
const NEXT_STEPS = "Tus siguientes pasos";

export function welcomeEmail(input: WelcomeEmailInput): EmailContent {
  const subject = `Bienvenido a ${input.programName} · THE HYBRID METHOD`;
  const { tests } = input;
  const deliveryNotice = tests ? PLAN_DELIVERY_NOTICE.fromTests : PLAN_DELIVERY_NOTICE.fromPayment;
  // Una sola acción principal en naranja: registrar las pruebas, si se piden.
  const whatsappButton = tests ? outlineButton : button;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Bienvenido a THE HYBRID METHOD</h1>
<p style="margin:0 0 16px;">Hola ${escapeHtml(input.customerName)}, ya eres parte de <strong>${escapeHtml(input.programName)}</strong>.</p>
<p style="margin:0 0 16px;"><strong>Periodo de pago:</strong> del ${escapeHtml(input.serviceStart)} al ${escapeHtml(input.serviceEnd)}</p>
${
  tests
    ? `<h2 style="margin:0 0 10px;font-size:18px;">${NEXT_STEPS}</h2>
${testsHtml(tests, input.programName)}`
    : ""
}
<p style="margin:0 0 16px;"><strong>${deliveryNotice}</strong></p>
<p style="margin:0;">Ferro te va a escribir por WhatsApp para conocer tus objetivos y arrancar con tu programa.${input.whatsappUrl ? " Si quieres adelantarte, escríbele tú:" : ""}</p>
${input.whatsappUrl ? whatsappButton(input.whatsappUrl, "Escribirle a Ferro") : ""}
${
  input.communityUrl
    ? `<p style="margin:16px 0 0;">${COMMUNITY_INVITE}</p>
${outlineButton(input.communityUrl, COMMUNITY_BUTTON)}`
    : ""
}
<p style="margin:16px 0 0;color:${COLORS.muted};font-size:14px;">Run. Lift. Hybrid.</p>`,
  );
  const text = [
    "Bienvenido a THE HYBRID METHOD",
    "",
    `Hola ${input.customerName}, ya eres parte de ${input.programName}.`,
    "",
    `Periodo de pago: del ${input.serviceStart} al ${input.serviceEnd}`,
    "",
    ...(tests ? [NEXT_STEPS, ...testsText(tests, input.programName), ""] : []),
    deliveryNotice,
    "",
    "Ferro te va a escribir por WhatsApp para conocer tus objetivos y arrancar con tu programa.",
    ...(input.whatsappUrl ? ["Si quieres adelantarte, escríbele tú:", input.whatsappUrl] : []),
    ...(input.communityUrl ? ["", COMMUNITY_INVITE, input.communityUrl] : []),
  ].join("\n");
  return { subject, html, text };
}

// ─── Tests Request (cliente, Fase 13) ───────────────────────────────────────

export type TestsRequestEmailInput = {
  /** Cambio de programa al renovar, recordatorio automático o envío de Ferro desde el panel. */
  kind: "program_change" | "reminder" | "request";
  customerName: string;
  programName: string;
  tests: TestsInvite;
};

const TESTS_REQUEST_COPY: Record<
  TestsRequestEmailInput["kind"],
  { subject: (program: string) => string; title: string; lead: (program: string) => string }
> = {
  program_change: {
    subject: (program) => `Tus pruebas iniciales de ${program} · THE HYBRID METHOD`,
    title: "Empiezas un programa nuevo",
    lead: (program) =>
      `ya estás en ${program}. Para preparar tu plan, Ferro necesita los resultados de sus pruebas iniciales.`,
  },
  reminder: {
    subject: (program) => `Recuerda registrar tus pruebas de ${program} · THE HYBRID METHOD`,
    title: "Faltan tus pruebas iniciales",
    lead: (program) =>
      `todavía no recibimos los resultados de tus pruebas iniciales de ${program}. Ferro los necesita para preparar tu plan.`,
  },
  request: {
    subject: (program) => `Tus pruebas iniciales de ${program} · THE HYBRID METHOD`,
    title: "Tus pruebas iniciales",
    lead: (program) =>
      `Ferro necesita los resultados de tus pruebas iniciales de ${program} para preparar tu plan.`,
  },
};

export function testsRequestEmail(input: TestsRequestEmailInput): EmailContent {
  const copy = TESTS_REQUEST_COPY[input.kind];
  const subject = copy.subject(input.programName);
  const lead = `Hola ${input.customerName}, ${copy.lead(input.programName)}`;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${copy.title}</h1>
<p style="margin:0 0 16px;">${escapeHtml(lead)}</p>
${testsHtml(input.tests, input.programName)}
<p style="margin:0 0 16px;"><strong>${PLAN_DELIVERY_NOTICE.fromTests}</strong></p>
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Si tienes dudas, escríbele a Ferro por WhatsApp.</p>`,
  );
  const text = [
    copy.title,
    "",
    lead,
    "",
    ...testsText(input.tests, input.programName),
    "",
    PLAN_DELIVERY_NOTICE.fromTests,
    "",
    "Si tienes dudas, escríbele a Ferro por WhatsApp.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Renewal Reminder (cliente, Fase 16) ────────────────────────────────────

export type RenewalReminderEmailInput = {
  kind: RenewalReminderKind;
  firstName: string;
  programName: string;
  /** Día en que termina (o terminó) el mes, ya formateado. */
  endsOn: string;
  /**
   * Hoy, ya formateado, si el de 7 días sale en el último día en que se le guarda su lugar; `null` si ya
   * se liberó (Fase 17, DECISIONS A53). Los otros recordatorios no lo usan.
   */
  placeHeldUntil?: string | null;
  renewUrl: string;
  /** Enlace `wa.me` con Ferro, o `null` si todavía no está configurado. */
  whatsappUrl: string | null;
  /** Página para dejar de recibir estos recordatorios. */
  optOutUrl: string;
};

const RENEW_BUTTON = "Renovar mi mes";
const WRITE_FERRO_BUTTON = "Escribirle a Ferro";
const RENEWAL_OPT_OUT = "Dejar de recibir estos recordatorios";

/** Textos de la maqueta `docs/mockups/recordatorios-propuesta.png` (DECISIONS A51). */
function renewalCopy({
  kind,
  firstName,
  programName,
  endsOn,
  placeHeldUntil,
}: RenewalReminderEmailInput): {
  subject: string;
  title: string;
  paragraphs: string[];
  /** El de antes no lleva botón de renovar: no se paga por adelantado (DECISIONS A28). */
  canRenew: boolean;
} {
  switch (kind) {
    case "before_end":
      return {
        subject: `Tu mes de ${programName} termina el ${endsOn}`,
        title: "Tu mes está por terminar",
        paragraphs: [
          `Hola ${firstName}, tu mes de ${programName} termina el ${endsOn}.`,
          "A partir de ese día puedes pagar el siguiente en nuestra página y seguir entrenando sin pausa.",
          "Si quieres cambiar de programa o tienes dudas, escríbele a Ferro.",
        ],
        canRenew: false,
      };
    case "after_3_days":
      return {
        subject: `Tu mes de ${programName} terminó`,
        title: "Tu mes terminó. ¿Seguimos?",
        paragraphs: [
          `Hola ${firstName}, tu mes de ${programName} terminó el ${endsOn}.`,
          "Renueva cuando quieras: tu nuevo mes empieza el día en que se confirma tu pago.",
        ],
        canRenew: true,
      };
    case "after_7_days":
      return {
        subject: `¿Retomamos tu entrenamiento, ${firstName}?`,
        title: placeHeldUntil ? "Tu lugar sigue aquí" : "¿Retomamos?",
        paragraphs: [
          `Hola ${firstName}, hace una semana terminó tu mes de ${programName}.`,
          placeHeldUntil
            ? `Te guardamos tu lugar hasta el final del día de hoy, ${placeHeldUntil}. Después se lo ofreceremos a otra persona.`
            : "Ya no podemos guardarte tu lugar, pero puedes volver a inscribirte: si no hay lugares, entras a la lista de espera.",
          "Si algo no te funcionó, cuéntaselo a Ferro.",
          "Es el último recordatorio que te mandamos de este mes.",
        ],
        canRenew: true,
      };
  }
}

export function renewalReminderEmail(input: RenewalReminderEmailInput): EmailContent {
  const { subject, title, paragraphs, canRenew } = renewalCopy(input);
  const { renewUrl, whatsappUrl, optOutUrl } = input;
  // En negritas, como en la maqueta: el programa y, en el primero, el día en que termina.
  const strong =
    input.kind === "before_end" ? [input.programName, input.endsOn] : [input.programName];
  const [greeting, ...rest] = paragraphs.map(escapeHtml);
  const lead = strong.map(escapeHtml).reduce((html, value) => {
    // La última vez que aparece: el nombre del cliente, que va antes, nunca se toca.
    const at = html.lastIndexOf(value);
    return `${html.slice(0, at)}<strong>${value}</strong>${html.slice(at + value.length)}`;
  }, greeting!);
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${title}</h1>
${[lead, ...rest].map((text) => `<p style="margin:0 0 16px;">${text}</p>`).join("\n")}
${canRenew ? button(renewUrl, RENEW_BUTTON) : ""}
${whatsappUrl ? outlineButton(whatsappUrl, WRITE_FERRO_BUTTON) : ""}`,
    `<br><a href="${escapeHtml(optOutUrl)}" style="color:${COLORS.muted};text-decoration:underline;">${RENEWAL_OPT_OUT}</a>`,
  );
  const text = [
    title,
    "",
    paragraphs.join("\n\n"),
    ...(canRenew ? ["", `${RENEW_BUTTON}:`, renewUrl] : []),
    ...(whatsappUrl ? ["", `${WRITE_FERRO_BUTTON}:`, whatsappUrl] : []),
    "",
    `${RENEWAL_OPT_OUT}:`,
    optOutUrl,
  ].join("\n");
  return { subject, html, text };
}

// ─── Place Offer y Friend Invitation (Fase 17) ──────────────────────────────

const plainParagraph = (html: string) => `<p style="margin:0 0 16px;">${html}</p>`;

/** Cómo pagar $0 con el cupón. Nunca escribe el código: se lo da Ferro (DECISIONS B27). */
function friendStepsHtml(): string {
  const items = FRIEND_STEPS.steps
    .map(
      ({ before, strong, after }) =>
        `<li style="margin:0 0 6px;">${before}<strong>${strong}</strong>${after}</li>`,
    )
    .join("");
  return `<p style="margin:0 0 8px;"><strong>${FRIEND_STEPS.title}</strong></p>
<ol style="margin:0 0 16px;padding-left:24px;">${items}</ol>
<p style="margin:0;color:${COLORS.muted};font-size:14px;">${FRIEND_STEPS.note}</p>`;
}

function friendStepsText(): string[] {
  return [
    FRIEND_STEPS.title,
    ...FRIEND_STEPS.steps.map(
      ({ before, strong, after }, index) => `${index + 1}. ${before}${strong}${after}`,
    ),
    "",
    FRIEND_STEPS.note,
  ];
}

export type PlaceOfferEmailInput = {
  firstName: string;
  programName: string;
  /** Forma de pago que eligió, para media frase: "suscripción mensual". */
  paymentType: string;
  /** Ferro lo admitió como amigo: lleva los pasos del cupón. */
  friend: boolean;
  /** "30 de diciembre a las 10:00". */
  expiresAt: string;
  continueUrl: string;
  declineUrl: string;
  /** Enlace `wa.me` con Ferro; solo se usa en el de amigos. */
  whatsappUrl: string | null;
};

const CONTINUE_BUTTON = "Continuar con mi pago";
const DECLINE_LINK = "Ya no me interesa";
const OFFER_TITLE = "Ya hay un lugar para ti";

/** Textos de `docs/mockups/lista-de-espera-propuesta.png` y `correo-amigos-propuesta.png`. */
export function placeOfferEmail(input: PlaceOfferEmailInput): EmailContent {
  const { firstName, programName, paymentType, friend, expiresAt, continueUrl, declineUrl } = input;
  const subject = `${OFFER_TITLE} en ${programName}`;
  const until = `Tu lugar está apartado hasta el ${expiresAt}.`;
  const next = "Después se lo ofreceremos a la siguiente persona.";
  const name = escapeHtml(firstName);
  const program = `<strong>${escapeHtml(programName)}</strong>`;
  const whatsappUrl = friend ? input.whatsappUrl : null;
  const body = friend
    ? [
        plainParagraph(
          `Hola ${name}, Ferro te apartó un lugar en ${program}. Ya tenemos tus datos.`,
        ),
        plainParagraph(`<strong>${escapeHtml(until)}</strong>`),
        friendStepsHtml(),
      ]
    : [
        plainParagraph(`Hola ${name}, se liberó un lugar y lo apartamos para ti.`),
        plainParagraph(`¿Quieres continuar con ${program} y ${escapeHtml(paymentType)}?`),
        plainParagraph(`<strong>${escapeHtml(until)}</strong> ${next}`),
      ];
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${OFFER_TITLE}</h1>
${body.join("\n")}
${button(continueUrl, CONTINUE_BUTTON)}
${whatsappUrl ? outlineButton(whatsappUrl, WRITE_FERRO_BUTTON) : ""}
<p style="margin:20px 0 0;"><a href="${escapeHtml(declineUrl)}" style="color:${COLORS.muted};text-decoration:underline;">${DECLINE_LINK}</a></p>`,
  );
  const text = [
    OFFER_TITLE,
    "",
    ...(friend
      ? [
          `Hola ${firstName}, Ferro te apartó un lugar en ${programName}. Ya tenemos tus datos.`,
          "",
          until,
          "",
          ...friendStepsText(),
        ]
      : [
          `Hola ${firstName}, se liberó un lugar y lo apartamos para ti.`,
          "",
          `¿Quieres continuar con ${programName} y ${paymentType}?`,
          "",
          `${until} ${next}`,
        ]),
    "",
    `${CONTINUE_BUTTON}:`,
    continueUrl,
    ...(whatsappUrl ? ["", `${WRITE_FERRO_BUTTON}:`, whatsappUrl] : []),
    "",
    `${DECLINE_LINK}:`,
    declineUrl,
  ].join("\n");
  return { subject, html, text };
}

export type FriendInvitationEmailInput = {
  /** El correo invitado: debe inscribirse con ese mismo. */
  email: string;
  signUpUrl: string;
  whatsappUrl: string | null;
};

export function friendInvitationEmail(input: FriendInvitationEmailInput): EmailContent {
  const { email, signUpUrl, whatsappUrl } = input;
  const subject = "Ferro te invitó a THE HYBRID METHOD";
  const title = "Tienes un lugar apartado";
  const intro = "Hola, Ferro te invitó a entrenar con él y te apartó un lugar.";
  const signUp = "Inscribirme";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${title}</h1>
${plainParagraph(intro)}
${plainParagraph(`Inscríbete con este mismo correo, <strong>${escapeHtml(email)}</strong>, para que la página te reconozca.`)}
${friendStepsHtml()}
${button(signUpUrl, signUp)}
${whatsappUrl ? outlineButton(whatsappUrl, WRITE_FERRO_BUTTON) : ""}`,
  );
  const text = [
    title,
    "",
    intro,
    "",
    `Inscríbete con este mismo correo, ${email}, para que la página te reconozca.`,
    "",
    ...friendStepsText(),
    "",
    `${signUp}:`,
    signUpUrl,
    ...(whatsappUrl ? ["", `${WRITE_FERRO_BUTTON}:`, whatsappUrl] : []),
  ].join("\n");
  return { subject, html, text };
}

// ─── Initial Tests (Ferro, Fase 12) ─────────────────────────────────────────

export type InitialTestsEmailInput = {
  /** El cliente corrigió unas pruebas que ya había enviado. */
  correction: boolean;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  programName: string;
  /** Fecha del envío o de la corrección, ya formateada. */
  submittedOn: string;
  /** Resultados ya formateados; `previous` solo en los que cambiaron con la corrección. */
  results: ReadonlyArray<{ label: string; value: string; previous: string | null }>;
  /** Comentario del cliente (texto libre, puede tener saltos de línea), o `null`. */
  comment: string | null;
  /** Ficha del cliente en el panel. */
  customerUrl: string;
  /** Enlace `wa.me` con el cliente. */
  whatsappUrl: string;
};

export function initialTestsEmail(input: InitialTestsEmailInput): EmailContent {
  const title = input.correction ? "Pruebas corregidas" : "Pruebas recibidas";
  const subject = `${title} · ${input.programName} · ${input.customerName}`;
  const lead = input.correction
    ? `${input.customerName} corrigió los resultados de sus pruebas iniciales.`
    : `${input.customerName} envió los resultados de sus pruebas iniciales. Ya puedes preparar su plan.`;
  const details = [
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["WhatsApp", input.customerWhatsapp],
    ["Programa", input.programName],
    [input.correction ? "Corregidas el" : "Enviadas el", input.submittedOn],
  ] as const;
  const results = input.results.map(
    ({ label, value, previous }) =>
      [label, previous ? `${value} (antes: ${previous})` : value] as const,
  );
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${title}</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}
<h2 style="margin:0;font-size:18px;">Resultados</h2>
${resultsTable(results)}
${
  input.comment
    ? `<p style="margin:0 0 6px;font-weight:bold;">Comentario del cliente:</p>
<p style="margin:0 0 16px;padding:4px 0 4px 14px;border-left:4px solid ${COLORS.volt};">${escapeHtml(input.comment).replaceAll("\n", "<br>")}</p>`
    : ""
}
${button(input.customerUrl, "Ver ficha del cliente")}
${outlineButton(input.whatsappUrl, "Escribir por WhatsApp")}`,
  );
  const text = [
    title,
    "",
    lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    "Resultados",
    ...results.map(([label, value]) => `${label}: ${value}`),
    ...(input.comment ? ["", "Comentario del cliente:", input.comment] : []),
    "",
    "Ver ficha del cliente:",
    input.customerUrl,
    "",
    "Escribir por WhatsApp:",
    input.whatsappUrl,
  ].join("\n");
  return { subject, html, text };
}

/** Como `rows`, pero con etiquetas largas que pueden ocupar varias líneas. */
function resultsTable(items: ReadonlyArray<readonly [string, string]>): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:12px 0 16px;border-collapse:collapse;">${items
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #e5e2db;color:${COLORS.muted};vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 0;border-bottom:1px solid #e5e2db;font-weight:bold;text-align:right;">${escapeHtml(value)}</td></tr>`,
    )
    .join("")}</table>`;
}

// ─── Plan Delivery (cliente, Fase 11) ───────────────────────────────────────

export type PlanDeliveryEmailInput = {
  customerName: string;
  programName: string;
  /** Días que cubre el plan, ya formateados. */
  startsOn: string;
  endsOn: string;
  weeks: number;
  /** Mensaje de Ferro (texto libre, puede tener saltos de línea), o `null`. */
  message: string | null;
  /** Nombre del PDF adjunto. */
  fileName: string;
  /** Enlace `wa.me` con Ferro, o `null` si todavía no está configurado. */
  whatsappUrl: string | null;
};

const CONTACT_FERRO = "Contactar a Ferro por WhatsApp";

export function planDeliveryEmail(input: PlanDeliveryEmailInput): EmailContent {
  const subject = `Tu plan de ${input.programName} · THE HYBRID METHOD`;
  const details = [
    ["Programa", input.programName],
    ["Fechas", `Del ${input.startsOn} al ${input.endsOn}`],
    ["Duración", `${input.weeks} ${input.weeks === 1 ? "semana" : "semanas"}`],
    ["Archivo", input.fileName],
  ] as const;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Tu plan está listo</h1>
<p style="margin:0;">Hola ${escapeHtml(input.customerName)}, Ferro te envía tu plan de entrenamiento. Lo encuentras en el PDF adjunto.</p>
${rows(details)}
${
  input.message
    ? `<p style="margin:0 0 6px;font-weight:bold;">Mensaje de Ferro:</p>
<p style="margin:0 0 16px;padding:4px 0 4px 14px;border-left:4px solid ${COLORS.volt};">${escapeHtml(input.message).replaceAll("\n", "<br>")}</p>`
    : ""
}
${
  input.whatsappUrl
    ? `<p style="margin:0;">¿Tienes dudas sobre tu plan? Escríbele a Ferro:</p>
${button(input.whatsappUrl, CONTACT_FERRO)}`
    : ""
}
<p style="margin:16px 0 0;color:${COLORS.muted};font-size:14px;">Guarda este correo para tener tu plan a la mano. Run. Lift. Hybrid.</p>`,
  );
  const text = [
    "Tu plan está listo",
    "",
    `Hola ${input.customerName}, Ferro te envía tu plan de entrenamiento. Lo encuentras en el PDF adjunto.`,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    ...(input.message ? ["", "Mensaje de Ferro:", input.message] : []),
    ...(input.whatsappUrl ? ["", `${CONTACT_FERRO}:`, input.whatsappUrl] : []),
    "",
    "Guarda este correo para tener tu plan a la mano.",
  ].join("\n");
  return { subject, html, text };
}

// ─── Payment Received (Ferro) ───────────────────────────────────────────────

export type PaymentReceivedEmailInput = {
  reference: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  programName: string;
  amount: string;
  /** Modalidad y método ya en texto (p. ej. "Transferencia bancaria (confirmada por ti)"). */
  method: string;
  /** Fecha de pago ya formateada. */
  paidAt: string;
  serviceStart: string;
  serviceEnd: string;
  /**
   * Si es un mes pagado por adelantado (DECISIONS A20): fechas sin hora del mes nuevo. Empieza
   * cuando termina el mes que el cliente ya tenía pagado.
   */
  prepaid: { from: string; to: string } | null;
  /** Botón "Registrar entrega del plan": la ficha del cliente en el panel (DECISIONS A46). */
  deliveryUrl: string;
  /** Cupón aplicado (Fase 7B). */
  discount?: EmailDiscount | null;
};

const DELIVERY_BUTTON = "Registrar entrega del plan";

/** Correo de Ferro con los datos del cliente y del pago, y el botón de entrega (A19). */
function paidWithDeliveryButton(
  input: Omit<PaymentReceivedEmailInput, "prepaid">,
  copy: { subject: string; title: string; lead: string },
): EmailContent {
  const details = [
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["WhatsApp", input.customerWhatsapp],
    ["Programa", input.programName],
    ["Modalidad", input.method],
    ...amountRows(input.amount, input.discount),
    ["Referencia", input.reference],
    ["Fecha de pago", input.paidAt],
    ["Periodo", `Del ${input.serviceStart} al ${input.serviceEnd}`],
  ] as const;
  const html = layout(
    copy.subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${escapeHtml(copy.title)}</h1>
<p style="margin:0;">${escapeHtml(copy.lead)}</p>
${rows(details)}
<p style="margin:0;">Cuando le entregues el plan, regístralo en su ficha del panel. Desde ahí también puedes enviárselo por correo en PDF:</p>
${button(input.deliveryUrl, DELIVERY_BUTTON)}
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Si no tienes la sesión iniciada, primero te pide entrar al panel. Los clientes que necesitan un plan nuevo aparecen en «Pendientes de plan»; los que todavía no envían sus pruebas iniciales, en «Esperando pruebas».</p>`,
  );
  const text = [
    copy.title,
    "",
    copy.lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    `${DELIVERY_BUTTON}:`,
    input.deliveryUrl,
  ].join("\n");
  return { subject: copy.subject, html, text };
}

export function paymentReceivedEmail(input: PaymentReceivedEmailInput): EmailContent {
  const lead = input.prepaid
    ? `El contrato quedó pagado por adelantado. Este cliente ya tiene un mes pagado hasta el ${input.prepaid.from}, así que este pago cubre del ${input.prepaid.from} al ${input.prepaid.to}. Ya recibió su confirmación y el correo de bienvenida.`
    : "El contrato quedó activo y el cliente recibió su confirmación y el correo de bienvenida.";
  return paidWithDeliveryButton(input, {
    subject: `Pago registrado · ${input.reference} · ${input.customerName}`,
    title: "Pago registrado",
    lead,
  });
}

// ─── Renewal Successful (Ferro) ─────────────────────────────────────────────

export type RenewalSuccessfulEmailInput = Omit<PaymentReceivedEmailInput, "prepaid"> & {
  /** Número de mes de la suscripción (2, 3, …). */
  monthNumber: number;
};

/** Renovación cobrada por Stripe (RF-08, RF-17): los mismos datos y su propio botón de entrega. */
export function renewalSuccessfulEmail(input: RenewalSuccessfulEmailInput): EmailContent {
  return paidWithDeliveryButton(input, {
    subject: `Renovación registrada · ${input.reference} · ${input.customerName}`,
    title: "Renovación registrada",
    lead: `La suscripción se renovó: es el mes ${input.monthNumber} de este cliente en ${input.programName}. Su servicio sigue activo y ya recibió la confirmación de su renovación.`,
  });
}

// ─── Subscription Renewed (cliente) ─────────────────────────────────────────

export type SubscriptionRenewedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Importe ya formateado. */
  amount: string;
  /** Fechas ya formateadas. */
  serviceStart: string;
  serviceEnd: string;
  /** Página "Administrar mi suscripción" (DECISIONS A33). */
  manageUrl: string;
  /** Cupón aplicado en esta renovación (Fase 7B). */
  discount?: EmailDiscount | null;
};

/** El cliente recibe la confirmación de cada renovación (RF-08). */
export function subscriptionRenewedEmail(input: SubscriptionRenewedEmailInput): EmailContent {
  const subject = `Tu suscripción se renovó · ${input.reference}`;
  const details = [
    ["Referencia", input.reference],
    ["Programa", input.programName],
    ...amountRows(input.amount, input.discount),
    ["Método", "Suscripción mensual con tarjeta"],
    ["Nuevo periodo", `Del ${input.serviceStart} al ${input.serviceEnd}`],
  ] as const;
  const lead = input.discount?.courtesy
    ? `Hola ${input.customerName}, se renovó tu mes de ${input.programName}, sin costo para ti. Tu plan sigue activo.`
    : `Hola ${input.customerName}, cobramos tu mes de ${input.programName}. Tu plan sigue activo.`;
  const note =
    "Tu suscripción se renueva cada mes hasta que la canceles. Ferro te entregará el plan de este mes por WhatsApp.";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Suscripción renovada</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}
<p style="margin:0;color:${COLORS.muted};font-size:14px;">${escapeHtml(note)} Stripe también te envía su recibo.</p>
${manageLinkHtml(input.manageUrl)}`,
  );
  const text = [
    "Suscripción renovada",
    "",
    lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    `${note} Stripe también te envía su recibo.`,
    ...manageLinkText(input.manageUrl),
  ].join("\n");
  return { subject, html, text };
}

// ─── Payment Failed (cliente y Ferro) ───────────────────────────────────────

export type PaymentFailedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Importe del cobro que falló, ya formateado. */
  amount: string;
  /** Página de Stripe para pagar la factura con otra tarjeta, si Stripe la dio. */
  payUrl: string | null;
};

/** Cobro de la renovación rechazado: el servicio queda suspendido (RF-18, RN-14). */
export function paymentFailedEmail(input: PaymentFailedEmailInput): EmailContent {
  const subject = `No pudimos cobrar tu suscripción · ${input.reference}`;
  const lead = `Hola ${input.customerName}, el cobro de ${input.amount} de tu suscripción a ${input.programName} no se completó.`;
  const paused = `Mientras el pago esté pendiente, tu servicio queda en pausa. Volveremos a intentar el cobro una vez al día durante los próximos ${RETRY_DAYS} días; en cuanto se pague, tu plan se reactiva solo. Si ninguno de los intentos pasa, tu suscripción se cancela y termina tu programación.`;
  const action = input.payUrl
    ? "Si tu tarjeta cambió o no tiene fondos, puedes pagar ahora con otra tarjeta:"
    : "Si tu tarjeta cambió o no tiene fondos, escríbele a Ferro por WhatsApp.";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">No pudimos cobrar tu suscripción</h1>
<p style="margin:0 0 16px;">${escapeHtml(lead)}</p>
<p style="margin:0 0 16px;">${escapeHtml(paused)}</p>
<p style="margin:0;">${escapeHtml(action)}</p>
${input.payUrl ? button(input.payUrl, "Pagar ahora") : ""}`,
  );
  const text = [
    "No pudimos cobrar tu suscripción",
    "",
    lead,
    "",
    paused,
    "",
    action,
    ...(input.payUrl ? [input.payUrl] : []),
  ].join("\n");
  return { subject, html, text };
}

export type PaymentFailedAlertEmailInput = {
  reference: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  programName: string;
  amount: string;
  /** Intento de cobro según Stripe (1, 2, …). */
  attempt: number;
};

/** Aviso a Ferro: una renovación falló y el servicio de ese cliente está suspendido. */
export function paymentFailedAlertEmail(input: PaymentFailedAlertEmailInput): EmailContent {
  const subject = `Pago fallido · ${input.reference} · ${input.customerName}`;
  const details = [
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["WhatsApp", input.customerWhatsapp],
    ["Programa", input.programName],
    ["Importe", input.amount],
    ["Referencia", input.reference],
    ["Intento", String(input.attempt)],
  ] as const;
  const lead = `Stripe no pudo cobrar la renovación de esta suscripción. El servicio queda suspendido hasta que se pague. Stripe reintenta el cobro una vez al día durante los próximos ${RETRY_DAYS} días; si ninguno pasa, la suscripción se cancela y el contrato queda cancelado. Ya le avisamos al cliente.`;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Pago fallido</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}`,
  );
  const text = [
    "Pago fallido",
    "",
    lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
  return { subject, html, text };
}

// ─── Purchase Confirmation (cliente, pago con Stripe) ───────────────────────

export type PurchaseConfirmationEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Importe ya formateado. */
  amount: string;
  /** Modalidad en texto (p. ej. "Pago único con tarjeta"). */
  method: string;
  /** Fechas ya formateadas. */
  serviceStart: string;
  serviceEnd: string;
  /** `true` si es un mes pagado por adelantado que empieza después (DECISIONS A20). */
  startsLater: boolean;
  /** `true` si es el primer pago de una suscripción (se renueva cada mes, RF-08). */
  renewsMonthly?: boolean;
  /** Con la suscripción: página "Administrar mi suscripción" (DECISIONS A33). */
  manageUrl?: string;
  /** Cupón aplicado (Fase 7B). */
  discount?: EmailDiscount | null;
};

export function purchaseConfirmationEmail(input: PurchaseConfirmationEmailInput): EmailContent {
  const subject = `Confirmación de compra · ${input.reference}`;
  const details = [
    ["Referencia", input.reference],
    ["Programa", input.programName],
    ...amountRows(input.amount, input.discount),
    ["Método", input.method],
    ["Vigencia", `Del ${input.serviceStart} al ${input.serviceEnd}`],
  ] as const;
  const received = input.discount?.courtesy
    ? "tu inscripción quedó registrada sin costo"
    : "recibimos tu pago";
  const lead = input.startsLater
    ? `Hola ${input.customerName}, ${received}. Este mes empieza el ${input.serviceStart}, cuando termina el que ya tenías pagado.`
    : `Hola ${input.customerName}, ${received}. Tu plan ya está activo.`;
  const renews = input.renewsMonthly
    ? "Tu suscripción se renueva sola cada mes, en la misma fecha, hasta que la canceles."
    : null;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Compra confirmada</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}
${renews ? `<p style="margin:0 0 16px;">${escapeHtml(renews)}</p>` : ""}
<p style="margin:0;color:${COLORS.muted};font-size:14px;">Guarda este correo como comprobante. Stripe también te envía su recibo.</p>
${renews && input.manageUrl ? manageLinkHtml(input.manageUrl) : ""}`,
  );
  const text = [
    "Compra confirmada",
    "",
    lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    ...(renews ? [renews, ""] : []),
    "Guarda este correo como comprobante. Stripe también te envía su recibo.",
    ...(renews && input.manageUrl ? manageLinkText(input.manageUrl) : []),
  ].join("\n");
  return { subject, html, text };
}

// ─── Payment Not Completed (cliente, pago asíncrono fallido) ────────────────

export type PaymentNotCompletedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Enlace para volver a intentarlo (la sección de inscripción de la landing). */
  retryUrl: string;
};

export function paymentNotCompletedEmail(input: PaymentNotCompletedEmailInput): EmailContent {
  const subject = `Tu pago no se completó · ${input.reference}`;
  const lead = `Hola ${input.customerName}, Stripe nos avisó que tu pago de ${input.programName} no se completó, así que no se hizo ningún cargo.`;
  const next =
    "Tu registro sigue pendiente durante 7 días. Puedes volver a intentarlo con tu mismo correo, con otra forma de pago o por transferencia.";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Tu pago no se completó</h1>
<p style="margin:0 0 16px;">${escapeHtml(lead)}</p>
<p style="margin:0;">${escapeHtml(next)}</p>
${button(input.retryUrl, "Intentarlo de nuevo")}`,
  );
  const text = ["Tu pago no se completó", "", lead, "", next, "", input.retryUrl].join("\n");
  return { subject, html, text };
}

// ─── Extra Payment Alert (Ferro) ────────────────────────────────────────────

export type ExtraPaymentAlertEmailInput = {
  reference: string;
  customerName: string;
  customerEmail: string;
  /** Importe cobrado por Stripe, ya formateado. */
  amount: string;
  /** ID del Payment Intent (o de la factura), para buscarlo en el Dashboard de Stripe. */
  stripePaymentIntentId: string;
  /**
   * Si el cobro es de una segunda suscripción del mismo contrato (p. ej. dos pestañas de Checkout):
   * su ID, para cancelarla en Stripe y que no se vuelva a cobrar (DECISIONS A31).
   */
  duplicateSubscriptionId?: string | null;
};

/**
 * Stripe confirmó un pago para un contrato que ya estaba pagado (p. ej. dos pestañas de Checkout).
 * No abre otro mes: Ferro decide en Stripe si lo reembolsa (los reembolsos son manuales).
 */
export function extraPaymentAlertEmail(input: ExtraPaymentAlertEmailInput): EmailContent {
  const subject = `Revisa un pago adicional · ${input.reference}`;
  const details = [
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["Referencia", input.reference],
    ["Importe", input.amount],
    ["Pago en Stripe", input.stripePaymentIntentId],
    ...(input.duplicateSubscriptionId
      ? ([["Suscripción duplicada", input.duplicateSubscriptionId]] as const)
      : []),
  ] as const;
  const lead = input.duplicateSubscriptionId
    ? "Stripe cobró una segunda suscripción para un contrato que ya tiene la suya. No se abrió otro mes. Cancela esa suscripción en el Dashboard de Stripe para que no se vuelva a cobrar y, si corresponde, reembolsa el pago."
    : "Stripe cobró un pago para un contrato que ya estaba pagado. No se abrió otro mes. Revísalo en el Dashboard de Stripe y, si corresponde, reembólsalo desde ahí.";
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">Revisa un pago adicional</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}`,
  );
  const text = [
    "Revisa un pago adicional",
    "",
    lead,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
  return { subject, html, text };
}

// ─── Portal de la suscripción: cancelación, cambio de programa (Fase 7) ─────

/** Texto del enlace al portal (`/suscripcion`, DECISIONS A33). */
export const MANAGE_SUBSCRIPTION_LABEL = "Administrar mi suscripción";
const MANAGE_SUBSCRIPTION_NOTE =
  "Para cancelar, cambiar de programa o actualizar tu tarjeta, entra a «Administrar mi suscripción»:";

function manageLinkHtml(manageUrl: string): string {
  return `<p style="margin:16px 0 0;color:${COLORS.muted};font-size:14px;">${escapeHtml(MANAGE_SUBSCRIPTION_NOTE)} <a href="${escapeHtml(manageUrl)}" style="color:${COLORS.ink};font-weight:bold;">${escapeHtml(MANAGE_SUBSCRIPTION_LABEL)}</a></p>`;
}

function manageLinkText(manageUrl: string): string[] {
  return ["", MANAGE_SUBSCRIPTION_NOTE, manageUrl];
}

/** Correo simple al cliente: título, párrafos, botón opcional y enlace opcional al portal. */
function customerNotice(input: {
  subject: string;
  title: string;
  paragraphs: readonly string[];
  details?: ReadonlyArray<readonly [string, string]>;
  action?: { href: string; label: string };
  manageUrl?: string;
}): EmailContent {
  const html = layout(
    input.subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${escapeHtml(input.title)}</h1>
${input.paragraphs.map((p) => `<p style="margin:0 0 16px;">${escapeHtml(p)}</p>`).join("\n")}
${input.details ? rows(input.details) : ""}
${input.action ? button(input.action.href, input.action.label) : ""}
${input.manageUrl ? manageLinkHtml(input.manageUrl) : ""}`,
  );
  const text = [
    input.title,
    "",
    ...input.paragraphs.flatMap((p) => [p, ""]),
    ...(input.details ? input.details.map(([label, value]) => `${label}: ${value}`) : []),
    ...(input.action ? ["", `${input.action.label}:`, input.action.href] : []),
    ...(input.manageUrl ? manageLinkText(input.manageUrl) : []),
  ]
    .join("\n")
    .trimEnd();
  return { subject: input.subject, html, text };
}

export type SubscriptionCancellationScheduledEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Último día del servicio, ya formateado. */
  endsOn: string;
  manageUrl: string;
};

/** Subscription Cancelled (cliente), al pedir la cancelación: termina al final del periodo (RF-19). */
export function subscriptionCancellationScheduledEmail(
  input: SubscriptionCancellationScheduledEmailInput,
): EmailContent {
  return customerNotice({
    subject: `Tu suscripción terminará el ${input.endsOn} · ${input.reference}`,
    title: "Cancelaste tu suscripción",
    paragraphs: [
      `Hola ${input.customerName}, recibimos la cancelación de tu suscripción a ${input.programName}.`,
      `Tu servicio sigue activo hasta el ${input.endsOn}: ese día termina el mes que ya pagaste y no se hará ningún otro cobro.`,
      "Si cambias de opinión antes de esa fecha, puedes deshacer la cancelación desde «Administrar mi suscripción».",
    ],
    manageUrl: input.manageUrl,
  });
}

export type SubscriptionCancellationRevertedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  /** Fecha del siguiente cobro, ya formateada. */
  renewsOn: string;
  manageUrl: string;
};

/** El cliente deshizo la cancelación en el portal: la suscripción vuelve a renovarse. */
export function subscriptionCancellationRevertedEmail(
  input: SubscriptionCancellationRevertedEmailInput,
): EmailContent {
  return customerNotice({
    subject: `Tu suscripción sigue activa · ${input.reference}`,
    title: "Tu suscripción sigue activa",
    paragraphs: [
      `Hola ${input.customerName}, deshiciste la cancelación de tu suscripción a ${input.programName}.`,
      `Se renovará como siempre: el siguiente cobro es el ${input.renewsOn}.`,
    ],
    manageUrl: input.manageUrl,
  });
}

export type SubscriptionPlanChangedEmailInput = {
  customerName: string;
  reference: string;
  fromProgramName: string;
  toProgramName: string;
  /** Importe mensual del programa nuevo, ya formateado. */
  amount: string;
  /** Fecha de la siguiente renovación, ya formateada. */
  effectiveOn: string;
  manageUrl: string;
};

/** Cambio de programa en el portal: aplica en la siguiente renovación, sin prorrateo (RN-08). */
export function subscriptionPlanChangedEmail(
  input: SubscriptionPlanChangedEmailInput,
): EmailContent {
  return customerNotice({
    subject: `Cambiaste a ${input.toProgramName} · ${input.reference}`,
    title: "Cambio de programa",
    paragraphs: [
      `Hola ${input.customerName}, cambiaste tu suscripción de ${input.fromProgramName} a ${input.toProgramName}.`,
      `El cambio aplica en tu siguiente renovación, el ${input.effectiveOn}. Hasta entonces sigues con ${input.fromProgramName}, que ya pagaste.`,
    ],
    details: [
      ["Programa nuevo", input.toProgramName],
      ["Importe mensual", input.amount],
      ["A partir del", input.effectiveOn],
    ],
    manageUrl: input.manageUrl,
  });
}

export type SubscriptionDiscountEndedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  promotionCode: string | null;
  /** Precio mensual normal, ya formateado. */
  amount: string;
  /** Fecha del siguiente cobro, ya formateada. */
  renewsOn: string;
  manageUrl: string;
};

/** La suscripción ya no tiene cupón: desde el siguiente cobro paga el precio normal (A34). */
export function subscriptionDiscountEndedEmail(
  input: SubscriptionDiscountEndedEmailInput,
): EmailContent {
  const code = input.promotionCode ? ` (código ${input.promotionCode})` : "";
  return customerNotice({
    subject: `Tu descuento terminó · ${input.reference}`,
    title: "Tu descuento terminó",
    paragraphs: [
      `Hola ${input.customerName}, el descuento${code} de tu suscripción a ${input.programName} terminó.`,
      `Tu siguiente cobro, el ${input.renewsOn}, será de ${input.amount}, el precio normal de tu suscripción. Si no quieres continuar, puedes cancelar antes de esa fecha.`,
      "Si te inscribiste sin tarjeta, registra una antes de esa fecha para no perder tu suscripción.",
    ],
    details: [
      ["Siguiente cobro", input.renewsOn],
      ["Importe mensual", input.amount],
    ],
    manageUrl: input.manageUrl,
  });
}

/** Por qué terminó la suscripción. */
export type SubscriptionEndReason = "requested" | "payment_failed";

export type SubscriptionEndedEmailInput = {
  customerName: string;
  reference: string;
  programName: string;
  reason: SubscriptionEndReason;
  /** Sección de inscripción de la landing, para volver. */
  rejoinUrl: string;
};

/** Subscription Cancelled (cliente), cuando la suscripción ya terminó. */
export function subscriptionEndedEmail(input: SubscriptionEndedEmailInput): EmailContent {
  const paragraphs =
    input.reason === "payment_failed"
      ? [
          `Hola ${input.customerName}, no pudimos cobrar tu suscripción a ${input.programName} en ninguno de los ${SUBSCRIPTION_PAYMENT_ATTEMPTS} intentos, así que se canceló y terminó tu programación.`,
          "No se hará ningún otro cobro. Si quieres volver a entrenar con Ferro, puedes inscribirte de nuevo cuando quieras.",
        ]
      : [
          `Hola ${input.customerName}, tu suscripción a ${input.programName} terminó. No se hará ningún otro cobro.`,
          "Gracias por entrenar con THE HYBRID METHOD. Si quieres volver, puedes inscribirte de nuevo cuando quieras.",
        ];
  return customerNotice({
    subject: `Tu suscripción terminó · ${input.reference}`,
    title: "Tu suscripción terminó",
    paragraphs,
    action: { href: input.rejoinUrl, label: "Volver a inscribirme" },
  });
}

export type SubscriptionChangeAlertEmailInput = {
  reference: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  programName: string;
} & (
  | { kind: "cancellation_scheduled"; endsOn: string }
  | { kind: "cancellation_reverted"; renewsOn: string }
  | { kind: "plan_changed"; toProgramName: string; amount: string; effectiveOn: string }
  | { kind: "discount_ended"; promotionCode: string | null; amount: string; renewsOn: string }
  | { kind: "ended"; reason: SubscriptionEndReason }
);

/** Aviso a Ferro de los cambios de una suscripción (Subscription Cancelled y A33). */
export function subscriptionChangeAlertEmail(
  input: SubscriptionChangeAlertEmailInput,
): EmailContent {
  let title: string;
  let lead: string;
  const extra: Array<readonly [string, string]> = [];
  switch (input.kind) {
    case "cancellation_scheduled":
      title = "Cancelación programada";
      lead = `El cliente canceló su suscripción. Su servicio sigue hasta el ${input.endsOn} y ya no se renovará. Ya le confirmamos la cancelación.`;
      extra.push(["Termina el", input.endsOn]);
      break;
    case "cancellation_reverted":
      title = "Cancelación deshecha";
      lead = `El cliente deshizo la cancelación: su suscripción se renovará el ${input.renewsOn}.`;
      extra.push(["Siguiente cobro", input.renewsOn]);
      break;
    case "plan_changed":
      title = "Cambio de programa";
      lead = `El cliente cambió de programa. A partir de su renovación del ${input.effectiveOn}, su programa será ${input.toProgramName} (${input.amount} al mes). Hasta entonces sigue con ${input.programName}.`;
      extra.push(["Programa nuevo", input.toProgramName], ["A partir del", input.effectiveOn]);
      break;
    case "discount_ended":
      title = "Descuento terminado";
      lead = `La suscripción ya no tiene descuento${input.promotionCode ? ` (código ${input.promotionCode})` : ""}. Su siguiente cobro, el ${input.renewsOn}, será de ${input.amount}, el precio normal. Ya le avisamos al cliente.`;
      extra.push(["Siguiente cobro", input.renewsOn], ["Importe mensual", input.amount]);
      break;
    case "ended":
      title =
        input.reason === "payment_failed"
          ? "Suscripción cancelada por pagos fallidos"
          : "Suscripción terminada";
      lead =
        input.reason === "payment_failed"
          ? `Ninguno de los ${SUBSCRIPTION_PAYMENT_ATTEMPTS} intentos de cobro pasó: la suscripción se canceló y el contrato quedó cancelado. Ya le avisamos al cliente.`
          : "La suscripción terminó y ya no se renovará. El contrato quedó cancelado. Ya le avisamos al cliente.";
      break;
  }
  const subject = `${title} · ${input.reference} · ${input.customerName}`;
  const details = [
    ["Cliente", input.customerName],
    ["Correo", input.customerEmail],
    ["WhatsApp", input.customerWhatsapp],
    ["Programa", input.programName],
    ["Referencia", input.reference],
    ...extra,
  ] as const;
  const html = layout(
    subject,
    `<h1 style="margin:0 0 12px;font-size:22px;">${escapeHtml(title)}</h1>
<p style="margin:0;">${escapeHtml(lead)}</p>
${rows(details)}`,
  );
  const text = [title, "", lead, "", ...details.map(([label, value]) => `${label}: ${value}`)].join(
    "\n",
  );
  return { subject, html, text };
}
