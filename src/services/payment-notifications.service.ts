import {
  Prisma,
  type Contract,
  type Customer,
  type PaymentMethod,
  type Program,
} from "@/generated/prisma/client";
import { getConfig, getWhatsAppNumber } from "@/lib/config";
import { getPrisma, type Db } from "@/lib/prisma";
import { formatBusinessDate, formatPrice } from "@/utils/format";
import { panelCustomerPath } from "@/utils/panel-links";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit } from "./audit.service";
import {
  sendPaymentReceivedEmail,
  sendPurchaseConfirmationEmail,
  sendRenewalSuccessfulEmail,
  sendSubscriptionRenewedEmail,
  sendTestsRequestEmail,
  sendTransferConfirmedEmail,
  sendWelcomeEmail,
} from "./email.service";
import type { AppliedDiscount } from "./discount.service";
import type { EmailDiscount } from "./email/templates";
import { createTestsInvitation } from "./initial-tests.service";
import { customerMonthNumber, type NewServicePeriod } from "./service-period.service";
import { manageSubscriptionUrl } from "./subscription-notifications.service";

/**
 * Correos después de un pago confirmado (SDD §7.5 paso 6, §7.6 paso 5, DECISIONS A19):
 * - Cliente: la confirmación (Transfer Confirmed o Purchase Confirmation) y Welcome.
 * - Ferro: Payment Received con todos los datos del cliente y el botón "Registrar entrega del plan",
 *   que abre la ficha del cliente en el panel (DECISIONS A46).
 *
 * Se envían después de la transacción. Un fallo se registra en la consola y en AuditLog y nunca
 * revierte el pago (SDD §10).
 */

/** Botón "Registrar entrega del plan": la ficha del cliente, que exige la sesión del panel. */
function deliveryUrl(customerId: string): string {
  return `${getConfig().APP_URL}${panelCustomerPath(customerId)}`;
}

/** Cómo se describe cada método al cliente y a Ferro. */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, { customer: string; ferro: string }> = {
  transfer: {
    customer: "Transferencia bancaria",
    ferro: "Transferencia bancaria (confirmada por ti)",
  },
  stripe_one_time: {
    customer: "Pago único con tarjeta",
    ferro: "Pago único con tarjeta (Stripe)",
  },
  stripe_subscription: {
    customer: "Suscripción mensual con tarjeta",
    ferro: "Suscripción mensual con tarjeta (Stripe)",
  },
};

export type PaidNotificationInput = {
  contract: Contract;
  customer: Customer;
  program: Program;
  /** Si con este mes se piden pruebas iniciales, el correo al cliente lleva su enlace (A48). */
  servicePeriod: NewServicePeriod;
  method: PaymentMethod;
  /** Importe cobrado (puede venir de Stripe), decimal en texto. */
  amount: `${number}`;
  currency: string;
  /** Acción de auditoría si un correo falla (p. ej. `transfer.notification_failed`). */
  failureAuditAction: string;
  /** Cupón de Stripe aplicado a este cobro (Fase 7B, DECISIONS A34). */
  discount?: AppliedDiscount | null;
};

/** Descuento para los correos: precio antes del cupón, monto descontado y si fue cortesía. */
export function emailDiscount(
  charged: `${number}`,
  currency: string,
  discount: AppliedDiscount | null | undefined,
): EmailDiscount | null {
  if (!discount) return null;
  const paid = new Prisma.Decimal(charged);
  return {
    listAmount: formatPrice(paid.plus(discount.amount).toFixed(2) as `${number}`, currency),
    discount: formatPrice(discount.amount.toFixed(2) as `${number}`, currency),
    promotionCode: discount.promotionCode,
    courtesy: paid.isZero(),
  };
}

export async function sendPaidNotifications(
  input: PaidNotificationInput,
  db: Db = getPrisma(),
): Promise<void> {
  const { contract, customer, program, servicePeriod, method } = input;
  const serviceStart = formatBusinessDate(contract.serviceStartDate!);
  const serviceEnd = formatBusinessDate(contract.serviceEndDate!);
  const amount = formatPrice(input.amount, input.currency);
  const discount = emailDiscount(input.amount, input.currency, input.discount);
  const labels = PAYMENT_METHOD_LABELS[method];
  const startsLater = contract.status === "scheduled";
  const whatsappNumber = getWhatsAppNumber();

  const confirmation: [string, () => Promise<unknown>] =
    method === "transfer"
      ? [
          "transfer_confirmed",
          () =>
            sendTransferConfirmedEmail({
              to: customer.email,
              customerName: customer.fullName,
              reference: contract.reference,
              programName: program.name,
              amount,
              serviceStart,
              serviceEnd,
            }),
        ]
      : [
          "purchase_confirmation",
          () =>
            sendPurchaseConfirmationEmail({
              to: customer.email,
              customerName: customer.fullName,
              reference: contract.reference,
              programName: program.name,
              amount,
              method: labels.customer,
              serviceStart,
              serviceEnd,
              startsLater,
              renewsMonthly: method === "stripe_subscription",
              manageUrl: method === "stripe_subscription" ? manageSubscriptionUrl() : undefined,
              discount,
            }),
        ];

  const emails: Array<[string, () => Promise<unknown>]> = [
    confirmation,
    [
      "welcome",
      async () =>
        sendWelcomeEmail({
          to: customer.email,
          customerName: customer.fullName,
          programName: program.name,
          serviceStart,
          serviceEnd,
          whatsappUrl: whatsappNumber
            ? buildWhatsAppLink(
                whatsappNumber,
                `Hola Ferro, soy ${customer.fullName}. Ya está activo mi plan de ${program.name} (${contract.reference}).`,
              )
            : null,
          communityUrl: getConfig().WHATSAPP_COMMUNITY_URL ?? null,
          tests: servicePeriod.initialTestId
            ? await createTestsInvitation(servicePeriod.initialTestId, program, "welcome", db)
            : null,
        }),
    ],
    [
      "payment_received",
      () =>
        sendPaymentReceivedEmail({
          reference: contract.reference,
          customerName: customer.fullName,
          customerEmail: customer.email,
          customerWhatsapp: customer.whatsapp,
          programName: program.name,
          amount,
          method: labels.ferro,
          paidAt: formatBusinessDate(servicePeriod.paidAt),
          serviceStart,
          serviceEnd,
          prepaid: startsLater
            ? {
                from: formatBusinessDate(contract.serviceStartDate!),
                to: formatBusinessDate(contract.serviceEndDate!),
              }
            : null,
          deliveryUrl: deliveryUrl(customer.id),
          discount,
        }),
    ],
  ];

  await sendEach(emails, contract, input.failureAuditAction, db);
}

/** Envía cada correo; un fallo se registra y no detiene los demás ni revierte nada (SDD §6.2). */
async function sendEach(
  emails: ReadonlyArray<readonly [string, () => Promise<unknown>]>,
  contract: Pick<Contract, "id" | "reference">,
  failureAuditAction: string,
  db: Db,
): Promise<void> {
  for (const [name, send] of emails) {
    try {
      await send();
    } catch (error) {
      console.error(
        `[payment] No se pudo enviar ${name} para ${contract.reference}:`,
        error instanceof Error ? error.name : "error desconocido",
      );
      await recordAudit(
        {
          action: failureAuditAction,
          actor: "system",
          entityType: "Contract",
          entityId: contract.id,
          metadata: { reference: contract.reference, email: name },
        },
        db,
      ).catch(() => undefined);
    }
  }
}

export type RenewalNotificationInput = Omit<PaidNotificationInput, "method" | "failureAuditAction">;

/**
 * Renovación de una suscripción (RF-08, RF-17, SDD §8.3): al cliente, la confirmación de su
 * renovación y, si cambió de programa, las pruebas iniciales del nuevo; a Ferro, Renewal Successful con los datos y el botón de entrega de ese mes. `program`
 * es el programa de ese mes (puede cambiar desde el portal, A21).
 */
export async function sendRenewalNotifications(
  input: RenewalNotificationInput,
  db: Db = getPrisma(),
): Promise<void> {
  const { contract, customer, program, servicePeriod } = input;
  const serviceStart = formatBusinessDate(servicePeriod.startDate);
  const serviceEnd = formatBusinessDate(servicePeriod.endDate);
  const amount = formatPrice(input.amount, input.currency);
  const discount = emailDiscount(input.amount, input.currency, input.discount);
  const { initialTestId } = servicePeriod;
  await sendEach(
    [
      [
        "subscription_renewed",
        () =>
          sendSubscriptionRenewedEmail({
            to: customer.email,
            customerName: customer.fullName,
            reference: contract.reference,
            programName: program.name,
            amount,
            serviceStart,
            serviceEnd,
            manageUrl: manageSubscriptionUrl(),
            discount,
          }),
      ],
      ...(initialTestId
        ? [
            [
              "tests_request",
              async () =>
                sendTestsRequestEmail({
                  kind: "program_change",
                  to: customer.email,
                  customerName: customer.fullName,
                  programName: program.name,
                  tests: await createTestsInvitation(initialTestId, program, "program_change", db),
                }),
            ] as const,
          ]
        : []),
      [
        "renewal_successful",
        async () =>
          sendRenewalSuccessfulEmail({
            reference: contract.reference,
            customerName: customer.fullName,
            customerEmail: customer.email,
            customerWhatsapp: customer.whatsapp,
            programName: program.name,
            amount,
            method: PAYMENT_METHOD_LABELS.stripe_subscription.ferro,
            paidAt: formatBusinessDate(servicePeriod.paidAt),
            serviceStart,
            serviceEnd,
            monthNumber: await customerMonthNumber(servicePeriod, customer.id, db),
            deliveryUrl: deliveryUrl(customer.id),
            discount,
          }),
      ],
    ],
    contract,
    "payment.notification_failed",
    db,
  );
}
