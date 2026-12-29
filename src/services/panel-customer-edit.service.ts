import type Stripe from "stripe";

import { getConfig } from "@/lib/config";
import { getPrisma } from "@/lib/prisma";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { getStripe } from "@/lib/stripe";

import { recordAudit } from "./audit.service";
import {
  applyEmailChange,
  assertEmailAvailable,
  STRIPE_SYNC_TRANSACTION,
  updateStripeCustomer,
} from "./customer.service";
import { sendEmailChangeCodeEmail } from "./email.service";
import { NotFoundError } from "./errors";
import {
  issueOneTimeCode,
  verifyOneTimeCode,
  type VerifyCodeResult,
} from "./one-time-code.service";
import { assertPanelPin } from "./panel-pin.service";
import type { RequestContext } from "./transfer.service";

/**
 * Editar los datos de un cliente desde su ficha (Fase 15, RF-25, DECISIONS B25, A50, SDD §7.9).
 * Quien llama ya validó la sesión del panel y los datos.
 *
 * - **Nombre y WhatsApp**: solo con la sesión.
 * - **Correo**: es la identidad del cliente (RF-15), así que pide el PIN y un código enviado al correo
 *   nuevo.
 *
 * Si el cliente tiene un cliente de Stripe, los datos cambian en los dos lados o en ninguno.
 *
 * Pagos, importes, contratos y fechas no se editan. La bitácora dice qué cambió, nunca los valores.
 */

type CustomerField = "fullName" | "whatsapp";

/**
 * Guarda el nombre y el WhatsApp (en E.164), también en Stripe. Devuelve qué cambió; sin cambios no
 * escribe nada ni llama a Stripe.
 */
export async function updateCustomerContact(
  input: { customerId: string } & Record<CustomerField, string>,
  context: RequestContext = {},
  db = getPrisma(),
  stripe: Pick<Stripe, "customers"> | null = getStripe(),
): Promise<{ changed: CustomerField[] }> {
  const { customerId, fullName, whatsapp } = input;
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
    const customer = await tx.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundError("Cliente", customerId);
    const next = { fullName, whatsapp };
    const changed = (["fullName", "whatsapp"] as const).filter(
      (field) => customer[field] !== next[field],
    );
    if (changed.length === 0) return { changed };
    await tx.customer.update({ where: { id: customerId }, data: next });
    await recordAudit(
      {
        action: "customer.updated",
        actor: "ferro",
        entityType: "Customer",
        entityId: customerId,
        ip: context.ip,
        userAgent: context.userAgent,
        metadata: {
          source: "panel",
          fields: changed,
          stripeUpdated: Boolean(customer.stripeCustomerId),
        },
      },
      tx,
    );
    if (customer.stripeCustomerId) {
      const { stripeCustomerId } = customer;
      await updateStripeCustomer(stripeCustomerId, { name: fullName, phone: whatsapp }, stripe);
    }
    return { changed };
  }, STRIPE_SYNC_TRANSACTION);
}

/**
 * Manda un código al correo nuevo. Antes comprueba que no sea el actual ni de otro cliente. Lanza
 * `EmailDeliveryError` si el correo no salió.
 */
export async function requestCustomerEmailChange(
  input: { customerId: string; email: string },
  db = getPrisma(),
  now: Date = new Date(),
): Promise<{ status: "sent" } | { status: "rate_limited"; retryAfterSeconds: number }> {
  const { customerId, email } = input;
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    select: { email: true },
  });
  if (!customer) throw new NotFoundError("Cliente", customerId);
  await assertEmailAvailable({ customerId, currentEmail: customer.email, to: email }, db);

  const issued = await issueOneTimeCode(
    {
      email,
      purpose: "customer_email_change",
      customerId,
      limits: {
        cooldown: RATE_LIMITS.panelEmailChangeCooldown,
        hourly: RATE_LIMITS.panelEmailChangeHourly,
      },
    },
    db,
    now,
  );
  if (issued.status === "rate_limited") return issued;
  await sendEmailChangeCodeEmail({
    to: issued.email,
    code: issued.code,
    expiresInMinutes: issued.expiresInMinutes,
  });
  return { status: "sent" };
}

export type ConfirmEmailChangeResult =
  { status: "changed"; email: string } | Exclude<VerifyCodeResult, { status: "verified" }>;

/**
 * Cambia el correo con el PIN y el código. El PIN va primero: uno incorrecto no gasta el código. El
 * código se consume en la misma transacción que el cambio: si Stripe falla, no cambia nada y el código
 * sigue sirviendo hasta que venza.
 */
export async function confirmCustomerEmailChange(
  input: { customerId: string; email: string; code: string; pin: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  stripe: Pick<Stripe, "customers"> | null = getStripe(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<ConfirmEmailChangeResult> {
  const { customerId, email, code, pin } = input;
  const exists = await db.customer.count({ where: { id: customerId } });
  if (exists === 0) throw new NotFoundError("Cliente", customerId);

  await assertPanelPin(
    {
      pin,
      pinHash,
      rule: RATE_LIMITS.panelEmailChangePin,
      audit: {
        action: "customer.email_change_pin_failed",
        entityType: "Customer",
        entityId: customerId,
        metadata: { source: "panel" },
      },
    },
    context,
    db,
    now,
  );

  return db.$transaction(async (tx) => {
    // Un código incorrecto no lanza: así el intento queda contado al confirmar la transacción.
    const verified = await verifyOneTimeCode(
      { email, purpose: "customer_email_change", code, customerId },
      tx,
      now,
    );
    if (verified.status !== "verified") return verified;
    const { to } = await applyEmailChange(
      { customerId, to: verified.email },
      {
        actor: "ferro",
        ip: context.ip,
        userAgent: context.userAgent,
        metadata: { source: "panel" },
      },
      stripe,
      tx,
    );
    return { status: "changed", email: to };
  }, STRIPE_SYNC_TRANSACTION);
}
