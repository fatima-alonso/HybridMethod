import { z } from "zod";

import {
  TEST_COMMENT_MAX_LENGTH,
  TEST_FIELD_ERRORS,
  TEST_FIELD_KEYS,
} from "@/content/initial-tests";
import { PROGRAM_SLUGS } from "@/content/programs";
import { isE164, isPhoneCountry, toE164, type CountryCode } from "@/lib/phone";
import { isValidDateString, type DateString } from "@/utils/business-calendar";
import { MAX_PLAN_WEEKS, MIN_PLAN_WEEKS } from "@/utils/plan-block";
import { PLAN_MESSAGE_MAX_LENGTH } from "@/utils/plan-file";

/**
 * Esquemas Zod compartidos entre cliente y servidor (SDD §9.5).
 */

/**
 * WhatsApp tal como lo envía el formulario (RF-05, DECISIONS A11): país elegido (México por
 * defecto) y número local. Se aceptan espacios, guiones, puntos y paréntesis, y un "+" inicial
 * (si el número trae su lada, esa manda sobre el país). Sale ya en formato E.164.
 */
export const whatsappInputSchema = z
  .object({
    country: z.string({ error: "Elige el país de tu número." }).refine(isPhoneCountry, {
      message: "Elige el país de tu número.",
    }),
    number: z
      .string({ error: "Escribe tu número de WhatsApp." })
      .trim()
      .min(1, "Escribe tu número de WhatsApp.")
      .max(30, "El número es demasiado largo.")
      .refine((value) => /^\+?[\d\s().-]+$/.test(value), {
        message: "Usa solo números y, si quieres, la lada con +.",
      }),
  })
  .transform((value, ctx) => {
    const e164 = toE164(value.number, value.country as CountryCode);
    if (!e164) {
      ctx.addIssue({
        code: "custom",
        path: ["number"],
        message: "Ese número no es válido para el país elegido.",
      });
      return z.NEVER;
    }
    return e164;
  });

/** WhatsApp ya normalizado en E.164 (`+525512345678`), como se guarda en Customer (SDD §5.3). */
export const e164Schema = z
  .string({ error: "El WhatsApp debe estar en formato internacional." })
  .refine(isE164, { message: "El WhatsApp debe estar en formato internacional (+52…)." });

/** Correo normalizado: sin espacios alrededor y en minúsculas (SDD §5.3). */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export const fullNameSchema = z
  .string({ error: "Escribe tu nombre completo." })
  .trim()
  .min(1, "Escribe tu nombre completo.")
  .min(3, "Escribe tu nombre completo.")
  .max(120, "El nombre es demasiado largo.");

export const emailSchema = z
  .string({ error: "Escribe tu correo electrónico." })
  .trim()
  .min(1, "Escribe tu correo electrónico.")
  .max(254, "El correo es demasiado largo.")
  .pipe(z.email("Escribe un correo electrónico válido."))
  .transform(normalizeEmail);

/**
 * Datos del cliente que se guardan en Customer (RF-16), con el WhatsApp ya en E.164.
 * Sin `country` del cliente (DECISIONS A1): el país del selector solo sirve para leer el número.
 */
export const customerDataSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  whatsapp: e164Schema,
});

export type CustomerDataInput = z.input<typeof customerDataSchema>;
export type CustomerData = z.output<typeof customerDataSchema>;

/** Formulario Athlete Application (RF-04, RF-05). */
export const applicationSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  whatsapp: whatsappInputSchema,
  program: z.enum(PROGRAM_SLUGS, { error: "Elige un programa." }),
  privacyAccepted: z.literal(true, { error: "Debes aceptar la política de privacidad." }),
});

export type ApplicationInput = z.input<typeof applicationSchema>;
export type Application = z.output<typeof applicationSchema>;

// ─── API de la Fase 3 (SDD §7.1, §7.6) ──────────────────────────────────────

/** `POST /api/verification/request`. */
export const verificationRequestSchema = z.object({ email: emailSchema });

/** Código OTP de 6 dígitos. Se toleran espacios y guiones al pegarlo. */
export const otpCodeSchema = z
  .string({ error: "Escribe el código de 6 dígitos." })
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "El código tiene 6 dígitos."));

/** `POST /api/verification/confirm`. */
export const verificationConfirmSchema = z.object({ email: emailSchema, code: otpCodeSchema });

/**
 * `POST /api/transfers`: el formulario completo salvo el correo, que se toma de la sesión de
 * verificación (SDD §7.2). Se vuelve a validar todo en el servidor (RF-05).
 */
export const transferRequestSchema = applicationSchema.omit({ email: true }).extend({
  /** Respuesta a "¿continuar con tu registro pendiente o cambiarlo?" (DECISIONS A20). */
  pendingAction: z.enum(["continue", "change"]).optional(),
});

export type TransferRequestBody = z.input<typeof transferRequestSchema>;

/**
 * Quien continúa desde el correo "Ya hay un lugar para ti" no llena sus datos otra vez: el servidor usa
 * los guardados del correo verificado (Fase 17, DECISIONS A53).
 */
const savedDataFields = {
  savedData: z.literal(true),
  program: z.enum(PROGRAM_SLUGS, { error: "Elige un programa." }),
  pendingAction: z.enum(["continue", "change"]).optional(),
};
export const savedTransferRequestSchema = z.object(savedDataFields);
export type SavedTransferRequestBody = z.input<typeof savedTransferRequestSchema>;

/**
 * `POST /api/checkout` (DECISIONS A26, A31): lo mismo que una transferencia más `mode`:
 * `payment` (pago único, Fase 5) o `subscription` (suscripción mensual, Fase 6). El Price y el
 * importe los decide el servidor con el programa de la BD (SDD §9.2).
 */
export const checkoutRequestSchema = transferRequestSchema.extend({
  mode: z.enum(["payment", "subscription"], { error: "Modalidad de pago no disponible." }),
  /**
   * Código que el cliente ya aplicó en el formulario de Stripe y dejó la suscripción en $0. Solo sirve
   * para que el servidor consulte en Stripe cuánto dura (DECISIONS A54).
   */
  couponCode: z.string().trim().min(1).max(100).optional(),
});

export const savedCheckoutRequestSchema = z.object({
  ...savedDataFields,
  mode: checkoutRequestSchema.shape.mode,
  couponCode: checkoutRequestSchema.shape.couponCode,
});

export type CheckoutMode = z.infer<typeof checkoutRequestSchema>["mode"];

export type CheckoutRequestBody = z.input<typeof checkoutRequestSchema>;

// ─── Confirmación de transferencias (Fase 4, DECISIONS A7) ──────────────────

/** PIN de aprobación de Ferro: de 6 a 12 dígitos. */
export const PIN_MIN_LENGTH = 6;
export const PIN_MAX_LENGTH = 12;
export const PIN_PATTERN = new RegExp(`^\\d{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`);

export const approvalPinSchema = z
  .string({ error: "Escribe tu PIN." })
  .trim()
  .min(1, "Escribe tu PIN.")
  .regex(PIN_PATTERN, `El PIN tiene de ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} dígitos.`);

/** `POST /api/transfers/confirm`: solo `{ token, pin }` (no existe `reject`, DECISIONS A5). */
export const transferConfirmSchema = z.object({
  token: z.string({ error: "Falta el enlace." }).min(1, "Falta el enlace.").max(128),
  pin: approvalPinSchema,
});

// ─── Entrega del plan (Fase 4, DECISIONS A19) ───────────────────────────────

const PLAN_MESSAGE_TOO_LONG = `El mensaje puede tener hasta ${PLAN_MESSAGE_MAX_LENGTH} caracteres.`;
const WEEKS_MESSAGE = `La duración va de ${MIN_PLAN_WEEKS} a ${MAX_PLAN_WEEKS} semanas.`;

/** Lo que Ferro escribe de un bloque: día de entrega y duración (Fase 10, DECISIONS A44). */
const planBlockFields = {
  deliveredOn: z
    .string({ error: "Elige la fecha de entrega." })
    .refine(isValidDateString, "Elige una fecha válida.")
    .transform((value) => value as DateString),
  weeks: z
    .number({ error: "Elige cuántas semanas dura el plan." })
    .int(WEEKS_MESSAGE)
    .min(MIN_PLAN_WEEKS, WEEKS_MESSAGE)
    .max(MAX_PLAN_WEEKS, WEEKS_MESSAGE),
};

// ─── Panel de Ferro (Fase 9, DECISIONS A43) ─────────────────────────────────

/** `POST /api/panel/login/request`. */
export const panelCodeRequestSchema = z.object({ email: emailSchema });

/** `POST /api/panel/login/confirm`: correo + código de un solo uso + PIN. */
export const panelLoginSchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  pin: approvalPinSchema,
});

/**
 * `POST /api/panel/deliveries`: registrar un bloque desde la ficha del cliente. `latestBlockId` es
 * el bloque más reciente que veía Ferro (`null` si no había): si ya no lo es, se rechaza.
 */
export const panelDeliverySchema = z.object({
  customerId: z.uuid({ error: "Falta el cliente." }),
  latestBlockId: z.uuid({ error: "Vuelve a cargar la ficha." }).nullable(),
  ...planBlockFields,
});

/** Lo que acompaña al PDF al enviar un plan (Fase 11, DECISIONS A45). */
const planEmailFields = {
  message: z
    .string({ error: "Revisa el mensaje." })
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(PLAN_MESSAGE_MAX_LENGTH, PLAN_MESSAGE_TOO_LONG))
    .transform((value) => value || null),
  pin: approvalPinSchema,
};

/** `POST /api/panel/deliveries/email`: registrar un bloque y enviar su PDF. */
export const panelDeliveryEmailSchema = panelDeliverySchema.extend(planEmailFields);

/** `POST /api/panel/deliveries/resend`: enviar (otra vez) el PDF del bloque más reciente. */
export const panelDeliveryResendSchema = z.object({
  blockId: z.uuid({ error: "Falta el bloque." }),
  ...planEmailFields,
});

/** `POST /api/panel/deliveries/correct`. */
export const panelDeliveryCorrectSchema = z.object({
  blockId: z.uuid({ error: "Falta el bloque." }),
  ...planBlockFields,
});

/** `POST /api/panel/deliveries/remove`. */
export const panelDeliveryRemoveSchema = z.object({
  blockId: z.uuid({ error: "Falta el bloque." }),
});

/**
 * `POST /api/panel/transfers/confirm` (Fase 14, DECISIONS A49). `programSlug` y `amount` son lo que
 * Ferro veía en la lista: si el contrato cambió, se rechaza. Nunca fijan el importe, que sale de la BD.
 */
export const panelTransferConfirmSchema = z.object({
  contractId: z.uuid({ error: "Falta la transferencia." }),
  programSlug: z.string({ error: "Vuelve a cargar la página." }).min(1).max(64),
  amount: z
    .string({ error: "Vuelve a cargar la página." })
    .regex(/^\d{1,8}\.\d{2}$/, "Vuelve a cargar la página."),
  pin: approvalPinSchema,
});

// ─── Lista de espera (Fase 17, DECISIONS A53) ───────────────────────────────

/** `POST /api/waitlist`: el formulario, sin el correo, y la forma de pago elegida. */
export const waitlistJoinSchema = applicationSchema.omit({ email: true }).extend({
  paymentType: z.enum(["transfer", "one_time", "subscription"], { error: "Elige cómo pagar." }),
});
export type WaitlistJoinBody = z.input<typeof waitlistJoinSchema>;

/** `POST /api/waitlist/continue` y `/decline`: el token del correo. */
export const waitlistTokenSchema = z.object({
  token: z.string({ error: "Falta el enlace." }).min(1, "Falta el enlace.").max(128),
});

/** `POST /api/panel/waitlist/admit`. `confirmOver`: la ventana advirtió que el cupo está lleno. */
export const panelAdmitSchema = z.object({
  entryId: z.uuid({ error: "Vuelve a cargar la página." }),
  friend: z.boolean(),
  confirmOver: z.boolean(),
});

export const panelInviteSchema = z.object({ email: emailSchema, confirmOver: z.boolean() });

export const panelInvitationRemoveSchema = z.object({
  invitationId: z.uuid({ error: "Vuelve a cargar la página." }),
});

export const MAX_QUOTA = 200;
const quotaNumber = z
  .number({ error: "Escribe un número." })
  .int("Escribe un número entero.")
  .min(0, "No puede ser menor que 0.")
  .max(MAX_QUOTA, `Puede ser hasta ${MAX_QUOTA}.`);

export const panelQuotaSchema = z.object({
  clients: quotaNumber,
  friends: quotaNumber,
  pin: approvalPinSchema,
});

const panelCustomerId = z.uuid({ error: "Falta el cliente." });

/** `POST /api/panel/customers/update` (Fase 15, DECISIONS A50): lo mismo que valida el formulario. */
export const panelCustomerUpdateSchema = z.object({
  customerId: panelCustomerId,
  fullName: fullNameSchema,
  whatsapp: whatsappInputSchema,
});

/** `POST /api/panel/customers/email/request`: el correo nuevo, a donde va el código. */
export const panelEmailChangeRequestSchema = z.object({
  customerId: panelCustomerId,
  email: emailSchema,
});

/** `POST /api/panel/customers/email/confirm`. */
export const panelEmailChangeConfirmSchema = panelEmailChangeRequestSchema.extend({
  code: otpCodeSchema,
  pin: approvalPinSchema,
});

/** `POST /api/panel/initial-tests/link` y `/cancel` (Fase 12, DECISIONS A47). */
export const panelInitialTestsSchema = z.object({
  customerId: z.uuid({ error: "Falta el cliente." }),
});

/** `POST /api/renewal-reminders/stop`: solo el token del enlace (Fase 16, DECISIONS A51). */
export const renewalOptOutSchema = z.object({
  token: z.string({ error: "Falta el enlace." }).min(1, "Falta el enlace.").max(128),
});

/**
 * `POST /api/initial-tests/save` y `/submit`: lo que escribió el cliente, como texto. El formato, los
 * límites y los campos obligatorios de cada programa los valida `parseTestInput` en el servicio.
 */
export const initialTestsSchema = z.object({
  token: z.string({ error: "Falta el enlace." }).min(1, "Falta el enlace.").max(128),
  results: z.partialRecord(z.enum(TEST_FIELD_KEYS), z.string().max(20, "Revisa este dato."), {
    error: "Revisa los resultados.",
  }),
  comment: z
    .string({ error: "Revisa el comentario." })
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(TEST_COMMENT_MAX_LENGTH, TEST_FIELD_ERRORS.commentTooLong))
    .transform((value) => value || null),
});
