/**
 * Textos del flujo de contratación (Fase 3): verificación del correo, método de pago y
 * transferencia pendiente. Los usan la interfaz y las rutas de la API.
 */

import { formatBusinessDate } from "@/utils/format";

/** Respuesta de `POST /api/verification/request`: igual exista o no el correo (RF-15). */
export const VERIFICATION_REQUESTED_MESSAGE = "Si el correo es válido, recibirás un código.";

/** Mensaje prellenado de WhatsApp de la pantalla de transferencia pendiente (RF-10). */
export function transferWhatsAppMessage(programName: string, reference: string): string {
  return `Hola Ferro, acabo de solicitar mi inscripción a ${programName}. Mi referencia es ${reference}. Quería avisarte sobre mi transferencia.`;
}

/** Respuestas de las reglas de contratación (SDD §7.3, DECISIONS A20). */
export const CONTRACT_RULE_MESSAGES = {
  pendingExists: "Encontramos un registro pendiente a tu nombre.",
  subscriptionActive:
    "Ya tienes una suscripción activa, así que no puedes contratar otra. Para cambiar de programa, cancelar o actualizar tu tarjeta, entra a «Administrar mi suscripción».",
  /** Mes con mes, sin pagos por adelantado (DECISIONS A28). */
  activePeriod: (activeUntil: Date) =>
    `Ya tienes un mes pagado hasta el ${formatBusinessDate(activeUntil)}. Podrás pagar tu siguiente mes a partir de ese día.`,
  pendingNotTransfer:
    "Tu registro pendiente es de pago con tarjeta. Para pagarlo por transferencia, elige «Cambiar».",
  pendingNotCard:
    "Tu registro pendiente es de otra modalidad. Para pagarlo con tarjeta, elige «Cambiar».",
} as const;

/** Pago con tarjeta (Stripe Checkout, Fase 5). */
export const CHECKOUT_MESSAGES = {
  unavailable:
    "El pago con tarjeta no está disponible en este momento. Puedes pagar por transferencia o intentarlo más tarde.",
  inProgress:
    "Ya recibimos tu pago con tarjeta y lo estamos procesando. Te avisaremos por correo en cuanto quede listo.",
} as const;

/** Paso del formulario de pago de Stripe incrustado (DECISIONS A27, A29, A31). */
export const CARD_STEP = {
  title: "Paga con tarjeta",
  subscriptionTitle: "Suscríbete con tarjeta",
  perMonth: "/ mes",
  /** Aviso de la suscripción (RF-08, RN-03): se cobra mes con mes desde el primer pago. */
  subscriptionNote:
    "Hoy pagas tu primer mes. Stripe cobra el siguiente en la misma fecha cada mes, hasta que canceles tu suscripción.",
  lead: "Completa tu pago en el formulario seguro de Stripe. Nosotros nunca vemos ni guardamos los datos de tu tarjeta.",
  referenceLabel: "Referencia",
  back: "Elegir otra forma de pago",
  loading: "Cargando el formulario de pago seguro…",
  loadError:
    "No pudimos cargar el formulario de pago. Revisa tu conexión, vuelve a intentarlo o elige transferencia.",
  confirmError:
    "No se pudo completar el pago. Revisa los datos de tu tarjeta e inténtalo de nuevo.",
  /** Código de descuento aplicado en el formulario de Stripe (Fase 7B, DECISIONS A34). */
  discountLabel: (code: string | null) => (code ? `Descuento (${code})` : "Descuento"),
  todayLabel: "Hoy pagas",
  courtesy: "Sin costo (cortesía)",
  discountDuration: {
    forever: "El descuento aplica en cada renovación.",
    repeating: (months: number) =>
      `El descuento aplica en tus primeros ${months} ${months === 1 ? "mes" : "meses"}.`,
    once: "El descuento aplica solo en este primer cobro; después pagas el precio normal.",
  },
  /** Mientras se cambia al formulario que pide tarjeta (cupón de $0 que termina, DECISIONS A54). */
  updating: "Actualizando el formulario con tu cupón…",
  /** Con un total de $0 no se pide tarjeta, salvo que el descuento termine (DECISIONS A54). */
  courtesyCardNote: {
    forever: "No necesitas registrar una tarjeta.",
    limited:
      "Hoy no necesitas tarjeta, pero registra una en «Administrar mi suscripción» antes de tu primer cobro.",
    required:
      "Hoy no se te cobra nada. Registra tu tarjeta para los cobros después de que termine tu descuento.",
  },
} as const;

/** Nombre de cada modalidad para el aviso del pendiente. */
export const PAYMENT_TYPE_LABELS: Record<string, string> = {
  transfer: "Transferencia",
  one_time: "Pago único",
  subscription: "Suscripción mensual",
};

/** Paso "¿continuar o cambiar?" cuando el cliente ya tiene un pendiente (DECISIONS A20). */
export const PENDING_STEP = {
  title: "Tienes un registro pendiente",
  found: (summary: string) => `Encontramos un registro pendiente: ${summary}.`,
  question: (requested: string) => `¿Quieres continuar con él o cambiarlo a ${requested}?`,
  continue: (pending: string) => `Continuar con ${pending}`,
  change: (requested: string) => `Cambiar a ${requested}`,
  back: "Volver",
};

/** Paso "ya tienes una suscripción" (409 subscription_active, DECISIONS A33). */
export const SUBSCRIPTION_ACTIVE_STEP = {
  title: "Ya tienes una suscripción",
  manage: "Administrar mi suscripción",
  managePage: "Ir a la página «Administrar mi suscripción»",
  back: "Volver",
};

export const VERIFY_STEP = {
  title: "Verifica tu correo",
  lead: (email: string) =>
    `Te enviamos un código de 6 dígitos a ${email}. Vence en 10 minutos. Revisa también tu carpeta de spam.`,
  codeLabel: "Código de verificación",
  submit: "Verificar",
  resend: "Reenviar código",
  resendIn: (seconds: number) => `Reenviar código en ${seconds} s`,
  resent: "Te enviamos un código nuevo. El anterior ya no funciona.",
  changeEmail: "Cambiar mis datos",
};

export const PAYMENT_STEP = {
  title: "Elige cómo pagar",
  lead: "Tu correo está verificado. La suscripción mensual tiene 10 % de descuento.",
  submit: "Continuar",
  back: "Cambiar mis datos",
  methods: [
    {
      id: "transfer",
      name: "Transferencia bancaria",
      description:
        "Ferro te envía los datos bancarios por WhatsApp. Tu plan empieza cuando confirma tu pago.",
      available: true,
    },
    {
      id: "one_time",
      name: "Pago único con tarjeta",
      description:
        "Pagas un mes aquí mismo, en el formulario seguro de Stripe. Tu plan empieza en cuanto se confirma tu pago.",
      available: true,
    },
    {
      id: "subscription",
      name: "Suscripción mensual con tarjeta",
      description:
        "10 % de descuento. Se cobra cada mes con Stripe, en la misma fecha, hasta que la canceles.",
      available: true,
    },
  ],
  unavailable: "Disponible muy pronto",
} as const;

export const TRANSFER_PENDING = {
  title: "Transferencia pendiente",
  lead: "Tu solicitud quedó registrada. Sigue estos pasos para completar tu pago:",
  referenceLabel: "Tu referencia",
  steps: [
    "Escríbele a Ferro por WhatsApp con el botón de abajo para recibir los datos bancarios.",
    "Haz la transferencia y usa tu referencia como concepto.",
    "Envíale tu comprobante por WhatsApp.",
    "Ferro confirma tu pago y empieza tu plan. Te avisaremos por correo.",
  ],
  whatsapp: "Escribir a Ferro por WhatsApp",
  noWhatsapp: "Ferro te contactará por WhatsApp al número que registraste.",
  keepReference: "Guarda tu referencia: la necesitarás para tu transferencia.",
  done: "Volver al inicio",
};

export const FLOW_ERRORS = {
  network: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
  generic: "Ocurrió un error. Intenta de nuevo en unos minutos.",
  sessionExpired: "Tu verificación venció. Te enviamos un código nuevo para continuar.",
};

/**
 * Página de regreso de Stripe Checkout (SDD §7.5): solo informa. El pago lo confirma el webhook,
 * nunca estas páginas, así que no muestran ni cambian ningún dato del contrato.
 */
export const CHECKOUT_RETURN_PAGES = {
  success: {
    metaTitle: "Pago enviado",
    title: "¡Gracias!",
    lead: "Estamos procesando tu pago. En cuanto se confirme te llegarán por correo tu confirmación de compra y la bienvenida a tu programa.",
    steps: [
      "Revisa tu correo (y la carpeta de spam) en los próximos minutos.",
      "Ferro te escribirá por WhatsApp y te entregará tu plan en 3 a 5 días hábiles. Si te pedimos pruebas iniciales en el correo, el plazo cuenta desde que envías tus resultados.",
    ],
    home: "Volver al inicio",
  },
} as const;
