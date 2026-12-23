/** Campos de una entrega del plan en el panel: fecha y duración (DECISIONS A44). */
export const DELIVERY_FIELDS = {
  dateLabel: "Fecha de entrega",
  dateHint: "Hoy por defecto. Cámbiala si entregaste el plan otro día.",
  dateRequired: "Elige la fecha de entrega.",
  dateFuture: "La fecha de entrega no puede ser futura.",
  dateBeforePayment: "La fecha de entrega no puede ser anterior al día del pago.",
  dateBeforePrevious: "La fecha de entrega no puede ser anterior a la del plan anterior.",
  dateOutOfRange: (min: string, max: string) => `Elige una fecha entre el ${min} y el ${max}.`,
  weeksLabel: "Duración del plan",
  weeksOption: (weeks: number) => `${weeks} semanas`,
  weeksOther: "Otra",
  weeksOtherLabel: "¿Cuántas semanas?",
  weeksRequired: "Elige cuántas semanas dura el plan.",
  weeksInvalid: (min: number, max: number) => `Escribe un número de ${min} a ${max} semanas.`,
  preview: (start: string, end: string) => `El plan va del ${start} al ${end}.`,
  previewAfterPrevious: "Empieza cuando termina el plan anterior.",
  previewNotice: (date: string) => `Aparecerá en «Pendientes de plan» el ${date}.`,
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;

/** Mensaje de la API para una fecha de entrega que no se acepta. */
export const DELIVERY_DATE_MESSAGES = {
  future: DELIVERY_FIELDS.dateFuture,
  before_payment: DELIVERY_FIELDS.dateBeforePayment,
  before_previous: DELIVERY_FIELDS.dateBeforePrevious,
} as const;

const dateFormatter = new Intl.DateTimeFormat("es-MX", {
  timeZone: "UTC",
  dateStyle: "long",
});

/** "2026-11-27" → "27 de noviembre de 2026" (la fecha no tiene hora: se formatea en UTC). */
export function formatDateString(value: string): string {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}
