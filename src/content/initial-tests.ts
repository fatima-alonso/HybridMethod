import type { ProgramSlug } from "./programs";

/**
 * Pruebas iniciales (Fase 12, RF-27, DECISIONS B21, A47): qué pruebas pide cada programa y los
 * textos del formulario, de la API, del panel y del correo a Ferro. Para cambiar las pruebas de un
 * programa basta con editar `PROGRAM_TESTS`; los resultados se guardan por clave de campo, así que
 * una clave ya usada no debe cambiar de significado.
 */

export const TEST_FIELD_KEYS = [
  "run5kTime",
  "run5kDate",
  "row1000Time",
  "ski1000Time",
  "squat5Load",
  "bench5Load",
  "hexDeadlift5Load",
  "overhead5Load",
] as const;

export type TestFieldKey = (typeof TEST_FIELD_KEYS)[number];

export type TestField = {
  label: string;
  hint?: string;
} & (
  | { kind: "time"; minSeconds: number; maxSeconds: number; example: string }
  | { kind: "date" }
  | { kind: "load"; minPounds: number; maxPounds: number }
);

/** Los límites solo atrapan errores de captura (p. ej. escribir segundos en lugar de minutos). */
const LOAD = { kind: "load", minPounds: 5, maxPounds: 1500 } as const;
const MINUTE = 60;

export const TEST_FIELDS: Record<TestFieldKey, TestField> = {
  run5kTime: {
    label: "Tiempo en 5 km",
    kind: "time",
    minSeconds: 10 * MINUTE,
    maxSeconds: 90 * MINUTE,
    example: "25:30",
  },
  run5kDate: { label: "Fecha de la marca de 5 km", kind: "date" },
  row1000Time: {
    label: "RowErg 1,000 m",
    kind: "time",
    minSeconds: 2 * MINUTE,
    maxSeconds: 20 * MINUTE,
    example: "3:45",
  },
  ski1000Time: {
    label: "SkiErg 1,000 m",
    kind: "time",
    minSeconds: 2 * MINUTE,
    maxSeconds: 20 * MINUTE,
    example: "4:10",
  },
  squat5Load: { label: "Sentadilla, 5 repeticiones", ...LOAD },
  bench5Load: { label: "Press de banca, 5 repeticiones", ...LOAD },
  hexDeadlift5Load: { label: "Peso muerto con barra hexagonal, 5 repeticiones", ...LOAD },
  overhead5Load: { label: "Overhead press, 5 repeticiones", ...LOAD },
};

const LOADS = ["squat5Load", "bench5Load", "hexDeadlift5Load", "overhead5Load"] as const;

/** Campos de cada programa, en el orden en que se muestran. Todos son obligatorios al enviar. */
export const PROGRAM_TESTS: Record<ProgramSlug, readonly TestFieldKey[]> = {
  "hm-run": ["run5kTime", "run5kDate"],
  "hm-strength": LOADS,
  "hm-complete": ["run5kTime", "run5kDate", "row1000Time", "ski1000Time", ...LOADS],
};

/** La marca de 5 km puede tener como máximo dos semanas. */
export const RUN_MARK_MAX_AGE_DAYS = 14;
export const TEST_COMMENT_MAX_LENGTH = 500;

export const PACE_LABEL = "Ritmo medio en 5 km";

export const TEST_FIELD_ERRORS = {
  required: "Este dato es obligatorio.",
  time: (example: string) => `Escríbelo en minutos y segundos, por ejemplo ${example}.`,
  timeRange: (min: string, max: string) => `Revisa el tiempo: debe estar entre ${min} y ${max}.`,
  load: "Escribe la carga en libras, solo el número (hasta un decimal).",
  loadRange: (min: number, max: number) =>
    `Revisa la carga: debe estar entre ${min} y ${max} libras.`,
  date: "Elige una fecha válida.",
  dateFuture: "La fecha no puede ser futura.",
  dateTooOld: (min: string) =>
    `Tu marca debe tener como máximo dos semanas: del ${min} en adelante. Si es más antigua, repite la prueba.`,
  commentTooLong: `El comentario puede tener hasta ${TEST_COMMENT_MAX_LENGTH} caracteres.`,
} as const;

/** Página del cliente (`/pruebas/[token]`). */
export const TESTS_PAGE = {
  metaTitle: "Pruebas iniciales",
  title: "Tus pruebas iniciales",
  greeting: (firstName: string, program: string) =>
    `Hola ${firstName}. Registra los resultados de tus pruebas de ${program}: con ellos Ferro prepara tu plan.`,
  draftNote:
    "Puedes guardar tu avance y volver con este mismo enlace. Ferro solo recibe tus resultados cuando los envías completos.",
  linkExpires: (date: string) => `Este enlace es personal y funciona hasta el ${date}.`,
  timeSuffix: "min:seg",
  loadSuffix: "lb",
  dateHint: "Máximo dos semanas de antigüedad; de preferencia, de la semana de tus pruebas.",
  pace: (pace: string) => `${PACE_LABEL}: ${pace}`,
  converterTitle: "¿Tus pesas están en kilos? Conviértelos a libras",
  converterLabel: "Kilos",
  converterResult: (pounds: string) => `= ${pounds} lb`,
  commentLabel: "Comentario para Ferro (opcional)",
  commentHint:
    "No incluyas información médica ni lesiones: eso háblalo directamente con Ferro por WhatsApp.",
  save: "Guardar avance",
  saving: "Guardando…",
  saved: "Avance guardado. Todavía no se lo enviamos a Ferro.",
  submit: "Enviar resultados",
  submitCorrection: "Enviar corrección",
  submitting: "Enviando…",
  fixErrors: "Revisa los campos marcados.",
  cancel: "Cancelar",
  submittedTitle: "Resultados enviados",
  submittedOn: (date: string) => `Los enviaste el ${date}.`,
  correctedOn: (date: string) => `Última corrección: ${date}.`,
  submittedNote: "Ferro ya los tiene. Puedes corregirlos hasta que recibas tu plan.",
  correct: "Corregir resultados",
  closedTitle: "Ya tienes tu plan",
  closedNote: "Ferro ya preparó tu plan, así que estos resultados ya no se pueden cambiar.",
  closedWithoutResults: "Ferro ya preparó tu plan, así que ya no hace falta enviar estas pruebas.",
  commentTitle: "Tu comentario",
  invalidTitle: "Enlace no válido o vencido",
  invalid: "Este enlace ya no funciona. Escríbele a Ferro por WhatsApp para que te mande otro.",
  unavailable: "No se pudo cargar la información. Intenta de nuevo en unos minutos.",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
} as const;

export const TESTS_API_MESSAGES = {
  linkUnavailable: TESTS_PAGE.invalid,
  planDelivered: "Ferro ya preparó tu plan: estos resultados ya no se pueden cambiar.",
  alreadySubmitted: "Ya habías enviado tus resultados. Vuelve a cargar la página para corregirlos.",
  emailAlreadySubmitted:
    "Este cliente ya envió sus pruebas. Si las tiene que corregir, crea un enlace y mándaselo por WhatsApp.",
  emailFailed: "El correo no salió. Intenta de nuevo en unos minutos o crea un enlace y cópialo.",
  tooManyEmails: "Ya le mandaste varios correos a este cliente. Intenta de nuevo en una hora.",
  noCurrentMonth: "Este cliente no tiene un mes pagado vigente.",
} as const;

/** Sección "Pruebas iniciales" de la ficha del cliente. */
export const PANEL_TESTS = {
  title: "Pruebas iniciales",
  empty: "Todavía no hay resultados.",
  pending: (program: string, date: string) =>
    `Esperando las pruebas de ${program}, pedidas el ${date}.`,
  pendingWithProgress: "El cliente ya guardó avance, pero no las ha enviado.",
  reminded: (date: string) => `Se le mandó un recordatorio el ${date}.`,
  pendingWithoutLink: "Su enlace ya no funciona: mándale otro.",
  latest: "Más recientes",
  submittedOn: (date: string) => `Enviadas el ${date}`,
  correctedOn: (date: string) => `corregidas el ${date}`,
  comment: "Comentario:",
  forDelivery: (program: string, date: string) => `Pruebas de ${program} · ${date}`,
  request: "Pedir pruebas iniciales",
  newLink: "Crear otro enlace",
  requesting: "Creando enlace…",
  sendEmail: "Enviar enlace por correo",
  resendEmail: "Reenviar enlace por correo",
  sendingEmail: "Enviando correo…",
  emailSent: (email: string) => `El enlace se envió a ${email}.`,
  linkReady: (program: string, date: string) =>
    `Enlace de las pruebas de ${program}. Cópialo y mándaselo al cliente por WhatsApp. Funciona hasta el ${date}.`,
  linkOnce: "Solo se muestra esta vez. Si lo pierdes, crea otro.",
  linkLabel: "Enlace para el cliente",
  close: "Cerrar",
  cancel: "Cancelar enlace",
  cancelQuestion:
    "¿Cancelar el enlace? El cliente ya no podrá abrir el formulario. Lo que haya guardado o enviado no se borra: si después creas otro enlace, abre las mismas pruebas. Si todavía no las envía, deja de estar en «Esperando pruebas» y puedes prepararle su plan sin ellas.",
  confirmCancel: "Sí, cancelar enlace",
  cancelling: "Cancelando…",
  keep: "No, dejarlo",
  cancelled: "Enlace cancelado. Ya no funciona.",
  copy: "Copiar enlace",
  copied: "Enlace copiado.",
  copyFailed: "No se pudo copiar. Selecciona el enlace y cópialo.",
} as const;
