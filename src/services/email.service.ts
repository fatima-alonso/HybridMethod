import { getConfig } from "@/lib/config";
import { getResendClient, RESEND_DEV_FROM } from "@/lib/resend";
import type { TestGuide } from "@/lib/test-guides";

import {
  dailySummaryEmail,
  extraPaymentAlertEmail,
  friendInvitationEmail,
  initialTestsEmail,
  paymentFailedAlertEmail,
  paymentFailedEmail,
  paymentNotCompletedEmail,
  paymentReceivedEmail,
  emailChangeCodeEmail,
  panelLoginCodeEmail,
  placeOfferEmail,
  planDeliveryEmail,
  purchaseConfirmationEmail,
  renewalReminderEmail,
  renewalSuccessfulEmail,
  subscriptionCancellationRevertedEmail,
  subscriptionCancellationScheduledEmail,
  subscriptionChangeAlertEmail,
  subscriptionDiscountEndedEmail,
  subscriptionEndedEmail,
  subscriptionPlanChangedEmail,
  subscriptionRenewedEmail,
  testsRequestEmail,
  transferConfirmedEmail,
  transferPendingEmail,
  verificationCodeEmail,
  welcomeEmail,
  type DailySummaryEmailInput,
  type EmailContent,
  type ExtraPaymentAlertEmailInput,
  type FriendInvitationEmailInput,
  type InitialTestsEmailInput,
  type PaymentFailedAlertEmailInput,
  type PaymentFailedEmailInput,
  type PaymentNotCompletedEmailInput,
  type PaymentReceivedEmailInput,
  type PlaceOfferEmailInput,
  type PlanDeliveryEmailInput,
  type PurchaseConfirmationEmailInput,
  type RenewalReminderEmailInput,
  type RenewalSuccessfulEmailInput,
  type SubscriptionCancellationRevertedEmailInput,
  type SubscriptionCancellationScheduledEmailInput,
  type SubscriptionChangeAlertEmailInput,
  type SubscriptionDiscountEndedEmailInput,
  type SubscriptionEndedEmailInput,
  type SubscriptionPlanChangedEmailInput,
  type SubscriptionRenewedEmailInput,
  type TestsInvite,
  type TestsRequestEmailInput,
  type TransferConfirmedEmailInput,
  type TransferPendingEmailInput,
  type WelcomeEmailInput,
} from "./email/templates";

/**
 * Envío de correos (SDD §6.2).
 *
 * - Con `RESEND_API_KEY`, se envía con Resend.
 * - Sin ella (solo desarrollo y pruebas: en producción es obligatoria), el correo se registra en la
 *   consola para poder probar los flujos sin claves reales (CLAUDE.md).
 * - Fuera del sitio real (staging, previews, local con clave), todos van a `STAGING_EMAIL_TO`; sin
 *   ella no se envía nada (DECISIONS A52). Todo correo debe salir por `sendEmail` para respetarlo.
 *
 * Un fallo al enviar lanza `EmailDeliveryError`; quien llama decide si eso detiene la operación
 * (un código OTP que no llegó) o solo se registra (nunca revierte un pago confirmado).
 */

export class EmailDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export type EmailAttachment = { filename: string; content: Uint8Array; contentType: string };
export type EmailMessage = EmailContent & { to: string; attachments?: EmailAttachment[] };
export type EmailResult = { mode: "resend"; id: string } | { mode: "console" };

/**
 * Destinatario y asunto finales (DECISIONS A52). Fuera del sitio real nunca se usa la dirección
 * original como destino: solo aparece en el asunto, para distinguir a quién le habría llegado.
 */
function resolveDelivery(message: EmailMessage): { to: string; subject: string } {
  const { isLiveSite, STAGING_EMAIL_TO } = getConfig();
  if (isLiveSite) return { to: message.to, subject: message.subject };
  if (!STAGING_EMAIL_TO) {
    const reason = "falta STAGING_EMAIL_TO: fuera de producción no se envían correos sin ella";
    console.error(`[email] Correo no enviado: ${reason}.`);
    throw new EmailDeliveryError(`Correo no enviado (${reason}).`);
  }
  return { to: STAGING_EMAIL_TO, subject: `[Prueba → ${message.to}] ${message.subject}` };
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const config = getConfig();
  const resend = getResendClient();

  if (!resend) {
    if (config.environment !== "test") {
      const attached = (message.attachments ?? [])
        .map((file) => `\n[email:dev] Adjunto: ${file.filename} (${file.content.length} bytes)`)
        .join("");
      console.info(
        `[email:dev] Para: ${message.to}\n[email:dev] Asunto: ${message.subject}${attached}\n${message.text}\n[email:dev] ──`,
      );
    }
    return { mode: "console" };
  }

  const { to, subject } = resolveDelivery(message);
  const { data, error } = await resend.emails.send({
    from: config.RESEND_FROM_EMAIL ?? RESEND_DEV_FROM,
    to,
    subject,
    html: message.html,
    text: message.text,
    attachments: message.attachments,
  });
  if (error || !data) {
    // Solo el tipo de error: el mensaje de Resend podría incluir datos del destinatario.
    throw new EmailDeliveryError(`Resend no aceptó el correo (${error?.name ?? "sin respuesta"}).`);
  }
  return { mode: "resend", id: data.id };
}

/**
 * Correo de Ferro para notificaciones. En desarrollo, si falta `FERRO_NOTIFICATION_EMAIL`, se usa
 * una dirección de ejemplo y el correo se registra en consola (no hay `RESEND_API_KEY`) o falla.
 */
function ferroEmail(): string {
  return getConfig().FERRO_NOTIFICATION_EMAIL ?? "ferro@example.com";
}

/** Verification Code (cliente). */
export function sendVerificationCodeEmail(input: {
  to: string;
  code: string;
  expiresInMinutes: number;
}): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...verificationCodeEmail(input) });
}

/** Panel Login Code (Ferro): código para entrar al panel, solo al correo autorizado (A43). */
export function sendPanelLoginCodeEmail(input: {
  to: string;
  code: string;
  expiresInMinutes: number;
}): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...panelLoginCodeEmail(input) });
}

/** Email Change Code: al correo nuevo de un cliente, para comprobar que es suyo (Fase 15, A50). */
export function sendEmailChangeCodeEmail(input: {
  to: string;
  code: string;
  expiresInMinutes: number;
}): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...emailChangeCodeEmail(input) });
}

/** Transfer Pending (Ferro), con el enlace privado de confirmación (RF-09, RF-13). */
export function sendTransferPendingEmail(input: TransferPendingEmailInput): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...transferPendingEmail(input) });
}

/** Daily Summary (Ferro): lo pendiente del día (Fase 14, DECISIONS B20 d, A49). */
export function sendDailySummaryEmail(input: DailySummaryEmailInput): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...dailySummaryEmail(input) });
}

/** Transfer Confirmed (cliente): Ferro confirmó la transferencia (RF-12). */
export function sendTransferConfirmedEmail(
  input: TransferConfirmedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...transferConfirmedEmail(input) });
}

type WithGuide = Omit<TestsInvite, "hasGuide"> & { guide: TestGuide | null };

/** La guía de las pruebas como adjunto, si existe el archivo (Fase 13). */
function guideAttachments(tests: WithGuide | null): EmailAttachment[] | undefined {
  return tests?.guide ? [{ ...tests.guide, contentType: "application/pdf" }] : undefined;
}

/**
 * Welcome (cliente): el servicio se activó (RF-12, RF-14). Si se le piden pruebas iniciales, con los
 * siguientes pasos, su enlace y la guía (RF-27).
 */
export function sendWelcomeEmail(
  input: Omit<WelcomeEmailInput, "tests"> & { to: string; tests: WithGuide | null },
): Promise<EmailResult> {
  const { tests } = input;
  return sendEmail({
    to: input.to,
    ...welcomeEmail({ ...input, tests: tests && { ...tests, hasGuide: Boolean(tests.guide) } }),
    attachments: guideAttachments(tests),
  });
}

/** Tests Request (cliente): cambio de programa, recordatorio o envío desde el panel (RF-27). */
export function sendTestsRequestEmail(
  input: Omit<TestsRequestEmailInput, "tests"> & { to: string; tests: WithGuide },
): Promise<EmailResult> {
  const { tests } = input;
  return sendEmail({
    to: input.to,
    ...testsRequestEmail({ ...input, tests: { ...tests, hasGuide: Boolean(tests.guide) } }),
    attachments: guideAttachments(tests),
  });
}

/** Payment Received (Ferro): pago registrado, incluida una transferencia confirmada (RF-13). */
export function sendPaymentReceivedEmail(input: PaymentReceivedEmailInput): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...paymentReceivedEmail(input) });
}

/** Initial Tests (Ferro): el cliente envió o corrigió sus pruebas iniciales (RF-27). */
export function sendInitialTestsEmail(input: InitialTestsEmailInput): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...initialTestsEmail(input) });
}

/** Plan Delivery (cliente): el plan en PDF que Ferro envía desde el panel (RF-26). */
export function sendPlanDeliveryEmail(
  input: PlanDeliveryEmailInput & { to: string; pdf: Uint8Array },
): Promise<EmailResult> {
  return sendEmail({
    to: input.to,
    ...planDeliveryEmail(input),
    attachments: [{ filename: input.fileName, content: input.pdf, contentType: "application/pdf" }],
  });
}

/** Purchase Confirmation (cliente): pago con Stripe confirmado por el webhook (RF-07). */
export function sendPurchaseConfirmationEmail(
  input: PurchaseConfirmationEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...purchaseConfirmationEmail(input) });
}

/** Payment Not Completed (cliente): un pago asíncrono (p. ej. OXXO) no se completó. */
export function sendPaymentNotCompletedEmail(
  input: PaymentNotCompletedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...paymentNotCompletedEmail(input) });
}

/** Extra Payment Alert (Ferro): Stripe cobró un contrato que ya estaba pagado. */
export function sendExtraPaymentAlertEmail(
  input: ExtraPaymentAlertEmailInput,
): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...extraPaymentAlertEmail(input) });
}

/** Renewal Reminder (cliente): su mes está por terminar o ya terminó (Fase 16, A51). */
export function sendRenewalReminderEmail(
  input: RenewalReminderEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...renewalReminderEmail(input) });
}

/** Place Offer (cliente): hay un lugar apartado para él, de la lista de espera (Fase 17, A53). */
export function sendPlaceOfferEmail(
  input: PlaceOfferEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...placeOfferEmail(input) });
}

/** Friend Invitation: Ferro invitó a un amigo desde el panel (Fase 17, A53). */
export function sendFriendInvitationEmail(
  input: FriendInvitationEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...friendInvitationEmail(input) });
}

/** Renewal Successful (Ferro): renovación cobrada, con su botón de entrega (RF-08, RF-17). */
export function sendRenewalSuccessfulEmail(
  input: RenewalSuccessfulEmailInput,
): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...renewalSuccessfulEmail(input) });
}

/** Subscription Renewed (cliente): confirmación de cada renovación (RF-08). */
export function sendSubscriptionRenewedEmail(
  input: SubscriptionRenewedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionRenewedEmail(input) });
}

/** Payment Failed (cliente): el cobro de la renovación falló y el servicio se suspende (RF-18). */
export function sendPaymentFailedEmail(
  input: PaymentFailedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...paymentFailedEmail(input) });
}

/** Payment Failed (Ferro): aviso de la suspensión (RF-18). */
export function sendPaymentFailedAlertEmail(
  input: PaymentFailedAlertEmailInput,
): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...paymentFailedAlertEmail(input) });
}

/** Subscription Cancelled (cliente): pidió la cancelación; sigue hasta el final del periodo (RF-19). */
export function sendSubscriptionCancellationScheduledEmail(
  input: SubscriptionCancellationScheduledEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionCancellationScheduledEmail(input) });
}

/** Subscription Cancelled (cliente): la suscripción ya terminó (RF-14). */
export function sendSubscriptionEndedEmail(
  input: SubscriptionEndedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionEndedEmail(input) });
}

/** El cliente deshizo la cancelación en el portal (DECISIONS A33). */
export function sendSubscriptionCancellationRevertedEmail(
  input: SubscriptionCancellationRevertedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionCancellationRevertedEmail(input) });
}

/** El cliente cambió de programa en el portal (RN-08, DECISIONS A33). */
export function sendSubscriptionPlanChangedEmail(
  input: SubscriptionPlanChangedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionPlanChangedEmail(input) });
}

/** Aviso a Ferro de una cancelación, un cambio de programa o una cancelación deshecha (A33). */
export function sendSubscriptionChangeAlertEmail(
  input: SubscriptionChangeAlertEmailInput,
): Promise<EmailResult> {
  return sendEmail({ to: ferroEmail(), ...subscriptionChangeAlertEmail(input) });
}

/** La suscripción perdió su cupón: desde el siguiente cobro paga el precio normal (A34). */
export function sendSubscriptionDiscountEndedEmail(
  input: SubscriptionDiscountEndedEmailInput & { to: string },
): Promise<EmailResult> {
  return sendEmail({ to: input.to, ...subscriptionDiscountEndedEmail(input) });
}
