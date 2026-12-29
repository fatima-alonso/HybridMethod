import type { RenewalReminderKind } from "@/generated/prisma/client";

/** Recordatorios de renovación (Fase 16, DECISIONS A51): la página de baja, su API y la ficha. */

export const RENEWAL_OPT_OUT_PAGE = {
  metaTitle: "Recordatorios de renovación",
  title: "Recordatorios de renovación",
  consequence:
    "Ya no te avisaremos cuando tu mes esté por terminar o haya terminado. Seguirás recibiendo tus confirmaciones de pago y tu plan.",
  submit: "Dejar de recibirlos",
  submitting: "Guardando…",
  doneTitle: "Listo",
  done: "Ya no recibirás estos recordatorios. Tus confirmaciones de pago y tu plan te seguirán llegando.",
  invalidTitle: "Este enlace no es válido",
  invalid:
    "El enlace está incompleto o ya venció. Usa el del recordatorio más reciente o escríbele a Ferro por WhatsApp.",
  unavailable: "No pudimos abrir esta página. Intenta de nuevo en unos minutos.",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;

const KIND_LABELS: Record<RenewalReminderKind, string> = {
  before_end: "3 días antes",
  after_3_days: "3 días después",
  after_7_days: "7 días después",
};

export const PANEL_RENEWAL = {
  title: "Recordatorios de renovación",
  kinds: KIND_LABELS,
  sent: (date: string) => `Enviado el ${date}`,
  scheduled: (date: string) => `Programado para el ${date}`,
  /** Ya toca (o se retrasó) y todavía puede salir. */
  next: "Sale en el próximo envío diario",
  missed: "No se envió",
  unconfirmed: "No se pudo confirmar si salió",
  optedOut: "El cliente pidió no recibirlos.",
  pendingTransfer: "En pausa: tiene una transferencia por confirmar.",
  beforeLaunch:
    "No se le envían: su mes ya había terminado cuando empezaron a funcionar los recordatorios.",
} as const;
