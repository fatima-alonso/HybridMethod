/**
 * Textos de los enlaces de confirmación de los correos anteriores a la Fase 14 (DECISIONS A49): la
 * página privada de Ferro y los mensajes de `POST /api/transfers/confirm`.
 */

export const LINK_PROBLEM_MESSAGES = {
  not_found: "Este enlace no es válido. Las transferencias por confirmar están en tu panel.",
  expired: "Este enlace ya venció. Puedes confirmar el pago desde tu panel.",
  used: "Este enlace ya se usó: el pago de este contrato ya está confirmado.",
  invalidated:
    "Este enlace ya no funciona (la contratación cambió o hubo 5 PIN incorrectos). Puedes confirmar el pago desde tu panel.",
} as const;

export const API_MESSAGES = {
  invalidPin: (remaining: number) =>
    remaining === 1
      ? "PIN incorrecto. Te queda 1 intento con este enlace."
      : `PIN incorrecto. Te quedan ${remaining} intentos con este enlace.`,
  tooManyPinAttempts:
    "PIN incorrecto. Hubo 5 intentos fallidos y este enlace se desactivó. Puedes confirmar el pago desde tu panel.",
  contractNotPending:
    "Este contrato ya no está pendiente de pago, así que no hay nada que confirmar.",
  pinNotConfigured:
    "La confirmación con PIN no está configurada en el servidor (falta FERRO_APPROVAL_PIN_HASH).",
} as const;

export const CONFIRM_PAGE = {
  metaTitle: "Confirmar transferencia",
  title: "Confirmar transferencia",
  question: "¿Confirmas que recibiste el pago?",
  readOnlyNote:
    "Abrir este enlace no cambia nada. El pago solo se confirma si escribes tu PIN y eliges «Sí, confirmar pago».",
  labels: {
    customerName: "Cliente",
    customerEmail: "Correo",
    programName: "Programa",
    amount: "Importe",
    method: "Método de pago",
    reference: "Referencia",
    status: "Estado del pago",
    createdAt: "Solicitado",
  },
  statusLabels: {
    pending_payment: "Pendiente de confirmación",
    expired: "Vencido sin pagar (puedes confirmar un pago tardío)",
    scheduled: "Pagado · mes por adelantado",
    active: "Pagado · plan activo",
    completed: "Pagado · plan terminado",
    payment_failed: "Pago fallido",
    cancelled: "Cancelado",
  },
  expiresAt: (date: string) => `El enlace vence el ${date} (hora del centro de México).`,
  remainingAttempts: (n: number) =>
    n === 1
      ? "Queda 1 intento de PIN con este enlace."
      : `Quedan ${n} intentos de PIN con este enlace.`,
  pinLabel: "PIN de aprobación",
  confirm: "Sí, confirmar pago",
  confirming: "Confirmando…",
  back: "No, regresar",
  backNote: "«No, regresar» no envía nada: el contrato sigue pendiente.",
  confirmedTitle: "Pago confirmado",
  confirmed: (reference: string) =>
    `El contrato ${reference} quedó activo. El cliente recibirá la confirmación y el correo de bienvenida.`,
  /**
   * Pago por adelantado (DECISIONS A20): el cliente ya tiene un mes pagado que termina en `start`,
   * así que este pago cubre el mes siguiente.
   */
  confirmedScheduled: (reference: string, start: string, end: string) =>
    `El contrato ${reference} quedó pagado por adelantado. Este cliente ya tiene un mes pagado hasta el ${start}, así que este pago cubre del ${start} al ${end}. El cliente recibirá la confirmación y el correo de bienvenida.`,
  period: (start: string, end: string) => `Periodo del plan: del ${start} al ${end}`,
  usedTitle: "Pago ya confirmado",
  usedAt: (date: string) => `Se confirmó el ${date}.`,
  invalidTitle: "Enlace no disponible",
  notPendingTitle: "Nada que confirmar",
  alreadyPaid: "Este contrato ya no está pendiente de pago: no hay nada que confirmar.",
  panel: "Ver transferencias en el panel",
  home: "Ir al inicio",
  unavailable: "No se pudo cargar la información. Intenta de nuevo en unos minutos.",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;
