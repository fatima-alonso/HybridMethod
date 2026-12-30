import type { PaymentType } from "@/generated/prisma/client";

/**
 * Cupo y lista de espera (Fase 17, DECISIONS A53): reglas y textos de la página del cliente. Los del
 * panel están en `panel-waitlist.ts`.
 */

/** Cupo si la fila de la BD no existe (la crea la migración). */
export const DEFAULT_QUOTA = { clients: 10, friends: 5 } as const;

/** Horas que un lugar queda apartado para quien sigue en la lista. */
export const OFFER_HOURS = 48;

/** Días después del fin del mes pagado en que se le guarda su lugar a quien no renueva (se libera el 8). */
export const RENEWAL_GRACE_DAYS = 7;

export const WAITLIST_PAYMENT_LABELS: Record<PaymentType, string> = {
  transfer: "Transferencia bancaria",
  one_time: "Pago único",
  subscription: "Suscripción mensual",
};

const inSentence: Record<PaymentType, string> = {
  transfer: "transferencia bancaria",
  one_time: "pago único",
  subscription: "suscripción mensual",
};

/** "HM RUN y suscripción mensual". */
export const choiceInSentence = (paymentType: PaymentType) => inSentence[paymentType];

export const NO_PLACE_STEP = {
  title: "Por ahora no hay lugares",
  lead: "Ferro trabaja con un número limitado de atletas para dar seguimiento a cada uno, y en este momento el cupo está lleno.",
  question:
    "¿Quieres entrar a la lista de espera? Te avisamos por correo cuando haya un lugar para ti.",
  choiceLabel: "Guardaremos tu elección",
  notCharged: "No se te cobró nada.",
  join: "Unirme a la lista",
  back: "Regresar",
} as const;

export const WAITING_STEP = {
  title: "Ya estás en la lista",
  lead: (firstName: string) =>
    firstName ? `${firstName}, te escribiremos a ` : "Te escribiremos a ",
  leadEnd: " en cuanto haya un lugar para ti.",
  programLabel: "Programa",
  paymentLabel: "Forma de pago",
  note: `Cuando te avisemos, tendrás ${OFFER_HOURS} horas para confirmar. No tendrás que llenar tus datos otra vez.`,
  whatsapp: "Escribirle a Ferro",
  leave: "Salir de la lista",
  leaveQuestion: "¿Quieres salir de la lista? Perderás tu lugar en la fila.",
  leaveConfirm: "Sí, salir de la lista",
  leaveCancel: "Quedarme en la lista",
} as const;

export const LEFT_STEP = {
  title: "Saliste de la lista",
  lead: "Ya no te avisaremos. Si cambias de opinión, puedes inscribirte otra vez cuando quieras.",
  done: "Volver al inicio",
} as const;

export const WAITLIST_WHATSAPP = (name: string, programName: string) =>
  `Hola Ferro, soy ${name}. Estoy en la lista de espera de ${programName}.`;

/** Página del correo "Ya hay un lugar para ti" (`/lugar/[token]`). */
export const OFFER_PAGE = {
  metaTitle: "Tu lugar",
  title: "Ya hay un lugar para ti",
  lead: (firstName: string) => `Hola ${firstName}, apartamos un lugar para ti.`,
  question: "¿Quieres continuar con ",
  until: (when: string) => `Tu lugar está apartado hasta el ${when}.`,
  verifyNote:
    "Ya tenemos tus datos. Solo te mandaremos un código a tu correo para confirmar que eres tú.",
  continue: "Continuar con mi pago",
  sending: "Enviando código…",
  back: "Volver",
  otherMethod: "En el siguiente paso puedes elegir otra forma de pago.",
  decline: "Ya no me interesa",
  unavailableTitle: "Este lugar ya no está apartado",
  unavailable:
    "El enlace venció, ya lo usaste o no es válido. Si todavía te interesa, puedes inscribirte otra vez en la página.",
  signUp: "Ir a inscribirme",
  loadError: "No pudimos abrir esta página. Intenta de nuevo en unos minutos.",
} as const;

/** Cómo pagar $0 con el cupón que da Ferro: en los correos de amigos y en la página de su lugar. */
export const FRIEND_STEPS = {
  title: "Al pagar:",
  steps: [
    { before: "Elige ", strong: "Suscripción mensual con tarjeta", after: "." },
    { before: "Escribe el ", strong: "cupón que te dio Ferro", after: "." },
    { before: "Revisa que diga ", strong: "$0", after: " y confirma." },
  ],
  note: "Stripe te pedirá una tarjeta, pero no se te cobrará mientras tengas tu cupón.",
} as const;

/** Confirmar "Ya no me interesa" (`/lugar/[token]/salir`). Abrirla no cambia nada. */
export const DECLINE_PAGE = {
  metaTitle: "Dejar mi lugar",
  title: "¿Ya no te interesa?",
  consequence:
    "Saldrás de la lista de espera y le ofreceremos tu lugar a otra persona. Si cambias de opinión, puedes inscribirte otra vez.",
  submit: "Sí, dejar mi lugar",
  submitting: "Guardando…",
  keep: "Quiero mi lugar",
  doneTitle: "Listo",
  done: "Saliste de la lista y dejaste tu lugar. Gracias por avisarnos.",
} as const;

export const WAITLIST_API_MESSAGES = {
  /** Solo se ve en una página abierta desde antes de publicar la Fase 17, que no conoce la lista. */
  noPlace:
    "Por ahora no hay lugares. No se te cobró nada. Actualiza la página para unirte a la lista de espera.",
  alreadyHasPlace: "Ya tienes un lugar: regresa y elige cómo pagar.",
  offerUnavailable: OFFER_PAGE.unavailable,
  savedDataMissing: "No encontramos tus datos. Inscríbete otra vez en la página.",
  codeNotSent: "No pudimos enviar el código. Espera un minuto y vuelve a intentarlo.",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;
