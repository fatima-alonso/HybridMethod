import type Stripe from "stripe";

import { Prisma, type Customer, type PrismaClient } from "@/generated/prisma/client";
import { getPrisma, type Db } from "@/lib/prisma";
import {
  customerDataSchema,
  emailSchema,
  normalizeEmail,
  type CustomerDataInput,
} from "@/lib/validations";

import { recordAudit, type AuditEntry } from "./audit.service";
import {
  EmailInUseError,
  InvalidEmailError,
  NotFoundError,
  StripeEmailUpdateError,
} from "./errors";

/**
 * Clientes (RF-16, SDD §5.3).
 *
 * El correo es la identidad del cliente: se normaliza antes de guardarlo y de buscarlo, y es
 * UNIQUE en la BD. Este servicio no expone datos de un cliente a partir de su correo: las rutas
 * públicas solo pueden usarlo después de una verificación OTP del correo (RN-12, DECISIONS A4).
 */

/**
 * Crea el cliente o, si el correo ya existe, actualiza su nombre y WhatsApp (DECISIONS A4).
 * Es atómico ante solicitudes simultáneas con el mismo correo (`INSERT … ON CONFLICT`).
 *
 * Solo debe llamarse con un correo ya verificado por OTP en la sesión (Fase 3).
 */
export async function upsertVerifiedCustomer(
  input: CustomerDataInput,
  db: Db = getPrisma(),
): Promise<Customer> {
  const data = customerDataSchema.parse(input);
  return db.customer.upsert({
    where: { email: data.email },
    create: data,
    update: { fullName: data.fullName, whatsapp: data.whatsapp },
  });
}

/**
 * Id del cliente con ese correo, o `null`. Uso interno (p. ej. asociar un OTP a un cliente);
 * su resultado nunca debe reflejarse en una respuesta pública (SDD §7.1).
 */
export async function findCustomerIdByEmail(
  email: string,
  db: Db = getPrisma(),
): Promise<string | null> {
  const customer = await db.customer.findUnique({
    where: { email: normalizeEmail(email) },
    select: { id: true },
  });
  return customer?.id ?? null;
}

/**
 * Cliente de Stripe del cliente (SDD §5.3 `stripeCustomerId`). Si no tiene, lo crea y lo guarda con
 * un compare-and-set: con dos solicitudes simultáneas gana la primera y la otra usa ese. La clave
 * de idempotencia hace que Stripe devuelva el mismo cliente a las dos durante 24 h.
 */
export async function ensureStripeCustomer(
  customer: Pick<Customer, "id" | "email" | "fullName" | "whatsapp" | "stripeCustomerId">,
  stripe: Pick<Stripe, "customers">,
  db: Db = getPrisma(),
): Promise<string> {
  if (customer.stripeCustomerId) return customer.stripeCustomerId;
  const created = await stripe.customers.create(
    {
      email: customer.email,
      name: customer.fullName,
      phone: customer.whatsapp,
      metadata: { customerId: customer.id },
    },
    { idempotencyKey: `customer-${customer.id}` },
  );
  await db.customer.updateMany({
    where: { id: customer.id, stripeCustomerId: null },
    data: { stripeCustomerId: created.id },
  });
  const saved = await db.customer.findUniqueOrThrow({
    where: { id: customer.id },
    select: { stripeCustomerId: true },
  });
  return saved.stripeCustomerId ?? created.id;
}

export type EmailChangeResult = {
  customerId: string;
  from: string;
  to: string;
  /** El cliente de Stripe que también se actualizó, o `null` si el cliente no tiene. */
  stripeCustomerId: string | null;
};

/**
 * Tiempo máximo de la transacción que cambia el correo: espera a Stripe adentro. Debe ser mayor que
 * los dos intentos de `STRIPE_EMAIL_UPDATE`, para no cancelar la BD con Stripe ya cambiado.
 */
export const EMAIL_CHANGE_TRANSACTION = { timeout: 25_000 } as const;
const STRIPE_EMAIL_UPDATE = { timeout: 8_000, maxNetworkRetries: 1 } as const;

/**
 * Cambia el correo de un cliente desde `npm run customer:change-email` (DECISIONS A35), que corre
 * quien mantiene el sistema. Desde el panel lo hace `panel-customer-edit.service` (Fase 15, A50).
 */
export async function changeCustomerEmail(
  input: { from: string; to: string },
  stripe: Pick<Stripe, "customers"> | null,
  db: PrismaClient = getPrisma(),
): Promise<EmailChangeResult> {
  const from = parseEmail(input.from);
  const to = parseEmail(input.to);
  if (from === to) throw new InvalidEmailError(SAME_EMAIL);

  return db.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { email: from }, select: { id: true } });
    if (!customer) throw new NotFoundError("Cliente", from);
    return applyEmailChange(
      { customerId: customer.id, to },
      { actor: "system", metadata: { via: "npm run customer:change-email" } },
      stripe,
      tx,
    );
  }, EMAIL_CHANGE_TRANSACTION);
}

/**
 * El cambio de correo, dentro de la transacción `tx` de quien llama. `to` ya está normalizado.
 *
 * Bloquea al cliente, revisa que el correo nuevo no sea de otro, lo cambia y lo audita
 * (`customer.email_changed`, sin los correos en la metadata). Si el cliente tiene un cliente de
 * Stripe, actualiza su correo al final y **dentro** de la transacción: si Stripe falla, no cambia
 * nada. Contratos, pagos y suscripción están ligados al cliente, no al correo.
 */
export async function applyEmailChange(
  input: { customerId: string; to: string },
  audit: Pick<AuditEntry, "actor" | "ip" | "userAgent" | "metadata">,
  stripe: Pick<Stripe, "customers"> | null,
  tx: Prisma.TransactionClient,
): Promise<EmailChangeResult> {
  const { customerId, to } = input;
  await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
  const customer = await tx.customer.findUnique({
    where: { id: customerId },
    select: { email: true, stripeCustomerId: true },
  });
  if (!customer) throw new NotFoundError("Cliente", customerId);
  await assertEmailAvailable({ customerId, currentEmail: customer.email, to }, tx);

  const { stripeCustomerId } = customer;
  try {
    await tx.customer.update({ where: { id: customerId }, data: { email: to } });
  } catch (error) {
    // Alguien se inscribió con ese correo después de la comprobación (`email` es UNIQUE).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new EmailInUseError();
    }
    throw error;
  }
  await recordAudit(
    {
      ...audit,
      action: "customer.email_changed",
      entityType: "Customer",
      entityId: customerId,
      metadata: { ...audit.metadata, stripeUpdated: Boolean(stripeCustomerId) },
    },
    tx,
  );
  if (stripeCustomerId) {
    if (!stripe) {
      throw new StripeEmailUpdateError(
        "el cliente tiene un cliente de Stripe y STRIPE_SECRET_KEY no está definida.",
      );
    }
    try {
      // Los recibos y facturas de Stripe van a este correo.
      await stripe.customers.update(stripeCustomerId, { email: to }, STRIPE_EMAIL_UPDATE);
    } catch (error) {
      throw error instanceof Error
        ? new StripeEmailUpdateError(error.message, error.name)
        : new StripeEmailUpdateError("Stripe falló.", "unknown");
    }
  }
  return { customerId, from: customer.email, to, stripeCustomerId };
}

const SAME_EMAIL = "El correo nuevo es igual al actual.";

/** El correo nuevo es distinto del actual y no es de otro cliente. */
export async function assertEmailAvailable(
  input: { customerId: string; currentEmail: string; to: string },
  db: Db,
): Promise<void> {
  if (input.to === input.currentEmail) throw new InvalidEmailError(SAME_EMAIL);
  const owner = await findCustomerIdByEmail(input.to, db);
  if (owner && owner !== input.customerId) throw new EmailInUseError();
}

function parseEmail(value: string): string {
  const parsed = emailSchema.safeParse(value);
  if (!parsed.success) {
    throw new InvalidEmailError(
      `${value}: ${parsed.error.issues[0]?.message ?? "correo inválido"}`,
    );
  }
  return parsed.data;
}
