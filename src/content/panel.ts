import type {
  PaymentMethod,
  PaymentStatus,
  PaymentType,
  SubscriptionStatus,
} from "@/generated/prisma/client";

/**
 * Textos del panel de Ferro (Fase 9, DECISIONS B20, A43): inicio de sesión, Clientes y ficha del
 * cliente, y los mensajes de `/api/panel/*`.
 */

export const PANEL_META = {
  title: "Panel",
  loginTitle: "Entrar al panel",
  customersTitle: "Clientes",
  customerTitle: "Cliente",
} as const;

export const PANEL_NAV = {
  label: "Panel",
  customers: "Clientes",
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
  periodNotFound: "No se encontró ese mes.",
  future: "La fecha de entrega no puede ser futura.",
  beforePayment: "La fecha de entrega no puede ser anterior al día del pago.",
} as const;

export const CUSTOMER_FILTER_LABELS = {
  pendientes: "Pendientes de plan",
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
  waiting: (days: number) =>
    days === 0
      ? "Sin plan · pagó hoy"
      : `Sin plan · ${days} ${days === 1 ? "día hábil" : "días hábiles"}`,
  delivered: "Plan registrado",
  inactive: "Inactivo",
  openWhatsApp: (name: string) => `Abrir WhatsApp con ${name}`,
  viewCustomer: (name: string) => `Ver ficha de ${name}`,
  unavailable: "No se pudo cargar la información. Intenta de nuevo en unos minutos.",
} as const;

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
  periodLabel: (sequence: number, reference: string) => `Mes ${sequence} · ${reference}`,
  current: "Vigente",
  upcoming: "Por empezar",
  period: (start: string, end: string) => `Del ${start} al ${end}`,
  paidAt: (date: string) => `Pagado el ${date}`,
  discount: (discount: string, code: string | null) =>
    code ? `Descuento ${discount} (código ${code})` : `Descuento ${discount}`,
  deliveredOn: (date: string) => `Plan entregado el ${date}`,
  deliveryPending: "Plan sin registrar",
  paymentsTitle: "Pagos",
  noPayments: "Sin pagos registrados.",
  subscriptionsTitle: "Suscripción",
  cancelAtPeriodEnd: "Se cancela al terminar el periodo",
  currentPeriodEnd: (date: string) => `Periodo actual hasta el ${date}`,
  withDiscount: "Con cupón",
  pendingContractsTitle: "Esperando pago",
  pendingContract: (reference: string, program: string) => `${reference} · ${program}`,
} as const;

export const PANEL_DELIVERY = {
  open: "Registrar entrega",
  dateLabel: "Fecha de entrega",
  dateHint: "Hoy por defecto. Es solo de referencia: no cambia el periodo ni los cobros.",
  confirm: "Guardar entrega",
  confirming: "Guardando…",
  cancel: "Cancelar",
  saved: (date: string) => `Entrega registrada el ${date}.`,
  alreadySaved: (date: string) => `La entrega ya estaba registrada el ${date}.`,
  networkError: PANEL_LOGIN.networkError,
  genericError: PANEL_LOGIN.genericError,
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
