import type {
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  SubscriptionStatus,
} from "@/generated/prisma/client";
import type { PlanStatus } from "@/utils/plan-block";
import { MAX_PLAN_FILE_BYTES, PLAN_MESSAGE_MAX_LENGTH } from "@/utils/plan-file";

import { DELIVERY_FIELDS, formatDateString } from "./plan-delivery";

/**
 * Textos del panel de Ferro (Fase 9, DECISIONS B20, A43): inicio de sesión, Clientes y ficha del
 * cliente, y los mensajes de `/api/panel/*`.
 */

const MAX_PLAN_FILE_MB = MAX_PLAN_FILE_BYTES / (1024 * 1024);

export const PANEL_META = {
  title: "Panel",
  loginTitle: "Entrar al panel",
  customersTitle: "Clientes",
  customerTitle: "Cliente",
  transfersTitle: "Transferencias",
} as const;

export const PANEL_NAV = {
  label: "Panel",
  customers: "Clientes",
  transfers: "Transferencias",
  waitlist: "Lista de espera",
  logout: "Cerrar sesión",
  loggingOut: "Cerrando…",
  logoutAll: "Cerrar todas las sesiones",
  logoutAllConfirm: "Se cerrará la sesión en todos tus dispositivos, también en este. ¿Continuar?",
} as const;

export const PANEL_LOGIN = {
  title: "Entrar al panel",
  intro: "Escribe tu correo. Te enviaremos un código de un solo uso para entrar junto con tu PIN.",
  emailLabel: "Correo",
  sendCode: "Enviar código",
  sending: "Enviando…",
  codeSent: (email: string) =>
    `Si ${email} está autorizado, te llegó un código. Vence en 10 minutos.`,
  codeLabel: "Código del correo",
  pinLabel: "PIN",
  pinHint: "El mismo PIN con el que confirmas transferencias.",
  submit: "Entrar",
  submitting: "Entrando…",
  changeEmail: "Usar otro correo",
  resend: "Enviar otro código",
  sessionNote: "La sesión dura 14 días en este dispositivo.",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;

export const PANEL_API_MESSAGES = {
  codeSent: "Si el correo está autorizado, te llegó un código.",
  invalidLogin:
    "El código o el PIN no son correctos, o el código venció. Después de varios intentos, pide un código nuevo.",
  sessionRequired: "Tu sesión terminó. Vuelve a entrar.",
  pinNotConfigured: "El PIN no está configurado en el servidor.",
  customerNotFound: "No se encontró ese cliente.",
  blockNotFound: "No se encontró esa entrega.",
  staleBlock:
    "Las entregas de este cliente cambiaron. Vuelve a cargar la página para ver las últimas.",
  missingDuration: "Completa la duración con «Corregir entrega» antes de enviar el plan.",
  fileMissing: "Elige el PDF del plan.",
  fileTooLarge: `El PDF pesa más de ${MAX_PLAN_FILE_MB} MB. Redúcelo e intenta de nuevo.`,
  fileNotPdf: "Ese archivo no es un PDF válido.",
  invalidPin: (remaining: number) =>
    remaining === 1
      ? "PIN incorrecto. Te queda 1 intento antes de que se bloqueen los envíos por un rato."
      : `PIN incorrecto. Te quedan ${remaining} intentos.`,
  pinLocked: (minutes: number) =>
    `Demasiados PIN incorrectos. Podrás enviar planes en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}. Mientras, el resto del panel funciona igual: puedes registrar la entrega sin enviarla.`,
  transferPinLocked: (minutes: number) =>
    `Demasiados PIN incorrectos. Podrás confirmar transferencias en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}. Mientras, el resto del panel funciona igual.`,
  invalidTransferPin: (remaining: number) =>
    remaining === 1
      ? "PIN incorrecto. Te queda 1 intento antes de que se bloqueen las confirmaciones por un rato."
      : `PIN incorrecto. Te quedan ${remaining} intentos.`,
  transferNotFound: "No se encontró esa transferencia.",
  transferNotPending: "Esta transferencia ya no está pendiente de pago: no hay nada que confirmar.",
  staleTransfer:
    "El cliente cambió esta contratación y no se confirmó nada. Revisa los datos actualizados antes de confirmar.",
  invalidEmailChangePin: (remaining: number) =>
    remaining === 1
      ? "PIN incorrecto. Te queda 1 intento antes de que se bloqueen los cambios de correo por un rato."
      : `PIN incorrecto. Te quedan ${remaining} intentos.`,
  emailChangePinLocked: (minutes: number) =>
    `Demasiados PIN incorrectos. Podrás cambiar correos en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}. Mientras, el resto del panel funciona igual.`,
  emailInUse: "Ese correo ya es de otro cliente. No se cambió nada.",
  emailCodeNotSent: "El código no salió. Revisa el correo e intenta de nuevo en un minuto.",
  invalidEmailCode: (remaining: number) =>
    remaining === 1
      ? "El código no es correcto. Te queda 1 intento."
      : `El código no es correcto. Te quedan ${remaining} intentos.`,
  emailCodeExpired: "El código venció o ya no es válido. Envía otro.",
  emailCodeAttempts: "Demasiados intentos con este código. Envía otro.",
  stripeContactFailed: "Stripe no respondió y no se guardó nada. Intenta de nuevo en unos minutos.",
  stripeEmailFailed:
    "Stripe no respondió y el correo no se cambió. Intenta de nuevo en unos minutos; si el código ya venció, envía otro.",
  planEmailFailed: "El correo no salió. El plan no se envió: intenta de nuevo en unos minutos.",
} as const;

export const CUSTOMER_FILTER_LABELS = {
  pendientes: "Pendientes de plan",
  pruebas: "Esperando pruebas",
  activos: "Activos",
  inactivos: "Inactivos",
  todos: "Todos",
} as const;

export const PANEL_CUSTOMERS = {
  title: "Clientes",
  searchLabel: "Buscar por nombre o correo",
  searchPlaceholder: "Nombre o correo",
  clearSearch: "Borrar búsqueda",
  resultCount: (count: number) =>
    count === 1 ? "1 cliente encontrado." : `${count} clientes encontrados.`,
  empty: {
    pendientes: "No hay clientes esperando su plan.",
    pruebas: "No hay clientes con pruebas iniciales por enviar.",
    activos: "No hay clientes con un mes pagado vigente.",
    inactivos: "No hay clientes inactivos.",
    todos: "Todavía no hay clientes con un mes pagado.",
  },
  noResults: (query: string) => `Ningún cliente coincide con «${query}».`,
  columns: {
    customer: "Cliente",
    program: "Programa",
    paymentType: "Modalidad",
    coverageEnd: "Fin del mes pagado",
    plan: "Plan",
    whatsapp: "WhatsApp",
  },
  coverageEnded: (date: string) => `Terminó el ${date}`,
  coverageEnds: (date: string) => `Termina el ${date}`,
  inactive: "Inactivo",
  openWhatsApp: (name: string) => `Abrir WhatsApp con ${name}`,
  viewCustomer: (name: string) => `Ver ficha de ${name}`,
  unavailable: "No se pudo cargar la información. Intenta de nuevo en unos minutos.",
} as const;

const businessDays = (days: number) => `${days} ${days === 1 ? "día hábil" : "días hábiles"}`;

/** Etiqueta de un cliente que no ha enviado sus pruebas iniciales (Fase 13). */
export function testsWaitingLabel(days: number): string {
  return days === 0 ? "Esperando pruebas · desde hoy" : `Esperando pruebas · ${businessDays(days)}`;
}

/** Etiqueta del plan de un cliente activo, en la lista y en su ficha. */
export function planStatusLabel(status: PlanStatus): string {
  switch (status.kind) {
    case "none":
      return status.daysWaiting === 0
        ? "Sin plan · desde hoy"
        : `Sin plan · ${businessDays(status.daysWaiting)}`;
    case "ended":
      return status.daysWaiting === 0
        ? "Su plan ya terminó"
        : `Su plan ya terminó · ${businessDays(status.daysWaiting)}`;
    case "ending":
      return `Su plan termina el ${formatDateString(status.endsOn)}`;
    case "no_duration":
      return "Falta la duración del plan";
    case "covered":
      return `Plan hasta el ${formatDateString(status.endsOn)}`;
  }
}

export const PANEL_CUSTOMER = {
  back: "Volver a clientes",
  notFound: "No se encontró este cliente.",
  status: { active: "Activo", inactive: "Inactivo", pendingPlan: "Pendiente de plan" },
  contactTitle: "Contacto",
  labels: {
    email: "Correo",
    whatsapp: "WhatsApp",
    since: "Cliente desde",
  },
  whatsappButton: "Escribir por WhatsApp",
  periodsTitle: "Meses pagados",
  periodLabel: (month: number, reference: string) => `Mes ${month} · ${reference}`,
  current: "Vigente",
  upcoming: "Por empezar",
  period: (start: string, end: string) => `Del ${start} al ${end}`,
  paidAt: (date: string) => `Pagado el ${date}`,
  discount: (discount: string, code: string | null) =>
    code ? `Descuento ${discount} (código ${code})` : `Descuento ${discount}`,
  blocksTitle: "Planes entregados",
  noBlocks: "Todavía no hay entregas registradas.",
  blockPhase: { current: "En curso", upcoming: "Por empezar", ended: "Terminado" },
  blockWeeks: (weeks: number) => `${weeks} ${weeks === 1 ? "semana" : "semanas"}`,
  blockNoDuration: "Sin duración registrada",
  blockCompleteDuration: "Completa la duración con «Corregir entrega» para saber cuándo termina.",
  blockDeliveredOn: (date: string) => `Entregado el ${date}`,
  blockNotice: (date: string) => `Pendiente de plan desde el ${date}`,
  planSent: (date: string, fileName: string) => `Enviado por correo el ${date} · ${fileName}`,
  planEmailProblem: {
    failed: "El plan no se envió por correo. La entrega sí quedó registrada.",
    unconfirmed:
      "No se pudo confirmar si el correo del plan salió. Pregúntale al cliente o envíalo de nuevo.",
  },
  planResendFailed: "El último reenvío del plan no salió por correo.",
  paymentsTitle: "Pagos",
  noPayments: "Sin pagos registrados.",
  subscriptionsTitle: "Suscripción",
  cancelAtPeriodEnd: "Se cancela al terminar el periodo",
  currentPeriodEnd: (date: string) => `Periodo actual hasta el ${date}`,
  withDiscount: "Con cupón",
  pendingContractsTitle: "Esperando pago",
  pendingContract: (reference: string, program: string) => `${reference} · ${program}`,
} as const;

/** Editar los datos de contacto (Fase 15, DECISIONS A50). */
export const PANEL_EDIT = {
  open: "Editar nombre y WhatsApp",
  nameLabel: "Nombre completo",
  whatsappLabel: "WhatsApp",
  countryLabel: "País del número de WhatsApp",
  submit: "Guardar cambios",
  submitting: "Guardando…",
  saved: "Datos guardados.",
  cancel: "Cancelar",
  networkError: DELIVERY_FIELDS.networkError,
  genericError: DELIVERY_FIELDS.genericError,
} as const;

export const PANEL_EMAIL_CHANGE = {
  open: "Cambiar correo",
  intro:
    "Le llegará un código al correo nuevo para comprobar que es suyo. Vence en 10 minutos: avísale antes por WhatsApp para que te lo mande.",
  emailLabel: "Correo nuevo",
  sendCode: "Enviar código",
  sending: "Enviando…",
  haveCode: "Ya tengo el código",
  codeSent: (email: string) => `Enviamos un código a ${email}. Pídeselo al cliente.`,
  codeFor: (email: string) => `Escribe el código que llegó a ${email}.`,
  codeLabel: "Código que recibió el cliente",
  pinLabel: "Tu PIN",
  consequence:
    "Con el correo nuevo se inscribirá, recibirá sus correos y administrará su suscripción. El anterior deja de servir.",
  submit: "Cambiar correo",
  submitting: "Cambiando…",
  resend: "Enviar otro código",
  back: "Usar otro correo",
  changed: (email: string) => `Correo cambiado a ${email}.`,
  networkError:
    "No hubo conexión con el servidor. Vuelve a cargar la página para ver si el correo cambió.",
} as const;

export const PANEL_DELIVERY = {
  open: "Registrar entrega",
  /** Con un plan en curso: el siguiente empieza cuando termina ese. */
  openEarly: "Adelantar siguiente plan",
  confirm: "Guardar entrega",
  correct: "Corregir entrega",
  confirmCorrection: "Guardar corrección",
  confirming: "Guardando…",
  cancel: "Cancelar",
  saved: "Entrega registrada.",
  corrected: "Entrega corregida.",
  remove: "Quitar este registro",
  removeQuestion:
    "¿Quitar esta entrega? Dejará de contar y el cliente volverá a su plan anterior, si tenía. No cambia su mes pagado ni sus cobros.",
  confirmRemove: "Sí, quitar",
  removing: "Quitando…",
  confirmAndSend: "Guardar y enviar plan",
  savedAndSent: (email: string) => `Entrega registrada. El plan se envió a ${email}.`,
  savedNotSent:
    "Entrega registrada, pero el correo no salió: el cliente no ha recibido su plan. Usa «Intentar de nuevo» en la entrega.",
  correctedAfterSending:
    "Entrega corregida. El correo que ya recibió el cliente tiene los datos anteriores: reenvía el plan si hace falta.",
  networkError: DELIVERY_FIELDS.networkError,
  genericError: DELIVERY_FIELDS.genericError,
} as const;

/** Envío del plan en PDF (Fase 11, DECISIONS A45). */
export const PLAN_EMAIL = {
  checkbox: "Enviar el plan por correo",
  recipient: (email: string) => `Se enviará a ${email}.`,
  fileLabel: "PDF del plan",
  fileHint: `Hasta ${MAX_PLAN_FILE_MB} MB. El archivo no se guarda: solo se envía.`,
  messageLabel: "Mensaje para el cliente (opcional)",
  messageTooLong: `El mensaje puede tener hasta ${PLAN_MESSAGE_MAX_LENGTH} caracteres.`,
  pinLabel: "Tu PIN",
  pinHint: "El mismo PIN con el que confirmas transferencias.",
  /** Botón que abre el formulario en la entrega más reciente. */
  open: { first: "Enviar plan por correo", again: "Reenviar plan", retry: "Intentar de nuevo" },
  submit: "Enviar plan",
  sending: "Enviando…",
  sent: (email: string) => `El plan se envió a ${email}.`,
} as const;

/** Transferencias por confirmar (Fase 14, DECISIONS B20 b, A49). */
export const PANEL_TRANSFERS = {
  title: "Transferencias",
  filters: { pendientes: "Por confirmar", vencidas: "Vencidas", confirmadas: "Confirmadas" },
  empty: {
    pendientes: "No hay transferencias por confirmar.",
    vencidas: "No hay transferencias vencidas.",
    confirmadas: "No hay transferencias confirmadas.",
  },
  hint: {
    pendientes: "Confirma cada pago cuando lo veas en tu banco.",
    vencidas: (days: number) =>
      `Contrataciones de los últimos ${days} días que vencieron sin pago. Si el dinero llegó tarde, todavía puedes confirmarlo.`,
    confirmadas: (days: number) => `Pagos confirmados en los últimos ${days} días.`,
  },
  waiting: (days: number) =>
    days === 0 ? "Desde hoy" : days === 1 ? "Hace 1 día" : `Hace ${days} días`,
  requestedOn: (date: string) => `Solicitada el ${date}`,
  paidOn: (date: string) => `Confirmada el ${date}`,
  open: "Confirmar pago",
  openLabel: (reference: string) => `Confirmar pago de ${reference}`,
  question: (amount: string, name: string) => `¿Recibiste ${amount} de ${name}?`,
  pinLabel: "Tu PIN",
  submit: "Sí, confirmar pago",
  submitting: "Confirmando…",
  cancel: "Cancelar",
  confirmed: (name: string, start: string, end: string) =>
    `Pago de ${name} confirmado. Su mes va del ${start} al ${end}. Le llegarán la confirmación y la bienvenida por correo.`,
  /** Ya tenía un mes pagado: este pago cubre el siguiente (DECISIONS A20). */
  confirmedScheduled: (name: string, start: string, end: string) =>
    `Pago de ${name} confirmado por adelantado. Ya tenía un mes pagado hasta el ${start}, así que este cubre del ${start} al ${end}. Le llegarán la confirmación y la bienvenida por correo.`,
  networkError:
    "No hubo conexión con el servidor. Vuelve a cargar la página para ver si el pago quedó confirmado.",
  genericError: DELIVERY_FIELDS.genericError,
} as const;

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  subscription: "Suscripción",
  one_time: "Pago único",
  transfer: "Transferencia",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  stripe_subscription: "Suscripción con tarjeta",
  stripe_one_time: "Pago único con tarjeta",
  transfer: "Transferencia",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  succeeded: "Pagado",
  pending: "Pendiente",
  failed: "Fallido",
  refunded: "Reembolsado",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: "Activa",
  past_due: "Pago vencido",
  incomplete: "Incompleta",
  canceled: "Cancelada",
  unpaid: "Sin pagar",
};
