import type { PlaceKind } from "@/generated/prisma/client";
import type { PlaceState } from "@/services/places.service";

import { OFFER_HOURS } from "./places";

/** Textos de la sección "Lista de espera" del panel (Fase 17, DECISIONS A53). */

export const PANEL_WAITLIST_MESSAGES = {
  stale: "La lista cambió y no se hizo nada. Revisa los datos actualizados.",
  quotaFull:
    "El cupo se llenó mientras veías esta ventana. No se hizo nada: revísalo e intenta de nuevo.",
  alreadyHasPlace: "Ese correo ya tiene un lugar.",
  already_invited: "Ese correo ya está invitado.",
  in_waitlist: "Esa persona ya está en la lista de espera: admítela desde ahí.",
  emailFailed: "El correo no salió y no se apartó ningún lugar. Intenta de nuevo en unos minutos.",
  invalidPin: (remaining: number) =>
    remaining === 1
      ? "PIN incorrecto. Te queda 1 intento antes de que se bloquee este cambio por un rato."
      : `PIN incorrecto. Te quedan ${remaining} intentos.`,
  pinLocked: (minutes: number) =>
    `Demasiados PIN incorrectos. Podrás cambiar el cupo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}. Mientras, el resto del panel funciona igual.`,
} as const;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const STATE_LABELS: Record<PlaceState, (count: number) => string> = {
  active: (n) => plural(n, "activo", "activos"),
  renewing: (n) => `${n} por renovar`,
  invited: (n) => plural(n, "invitado", "invitados"),
  offered: (n) => plural(n, "apartado", "apartados"),
  transfer: (n) => `${n} con transferencia por confirmar`,
  paying: (n) => plural(n, "pagando ahora", "pagando ahora"),
};

/** "8 activos, 1 por renovar y 1 apartado para Mariana López". */
export function placesSummary(places: ReadonlyArray<{ state: PlaceState; name: string }>): string {
  const parts = (Object.keys(STATE_LABELS) as PlaceState[]).flatMap((state) => {
    const matching = places.filter((place) => place.state === state);
    if (matching.length === 0) return [];
    const label = STATE_LABELS[state](matching.length);
    return [
      state === "offered" && matching.length === 1 ? `${label} para ${matching[0]!.name}` : label,
    ];
  });
  return new Intl.ListFormat("es-MX", { type: "conjunction" }).format(parts);
}

export const PANEL_WAITLIST = {
  metaTitle: "Lista de espera",
  title: "Lista de espera",
  invite: "Invitar amigo",
  changeQuota: "Cambiar cupo",
  clients: "Clientes",
  friends: "Amigos",
  places: (used: number, quota: number) => `${used} de ${quota} lugares`,
  free: (count: number) => (count === 1 ? "Queda 1 lugar" : `Quedan ${count} lugares`),
  freeFriends: (count: number) =>
    count === 1 ? "Queda 1 lugar de cortesía" : `Quedan ${count} lugares de cortesía`,
  empty: "Nadie está esperando un lugar.",
  columns: {
    customer: "Cliente",
    choice: "Programa y pago",
    since: "En la lista desde",
    status: "Estado",
  },
  offered: { client: "Lugar apartado", friend: "Lugar de amigo apartado" } satisfies Record<
    PlaceKind,
    string
  >,
  offerUntil: (when: string) => `Vence el ${when}`,
  waiting: "En espera",
  next: "Siguiente en la lista",
  admit: "Admitir",
  admitLabel: (name: string) => `Admitir a ${name}`,
  cancel: "Cancelar",
  networkError: "No hubo conexión con el servidor. Revisa tu internet e intenta de nuevo.",
  genericError: "Ocurrió un error. Intenta de nuevo en unos minutos.",
  busy: "Guardando…",
} as const;

export const ADMIT_DIALOG = {
  title: (name: string) => `¿Admitir a ${name}?`,
  friend: "Es mi amigo (usará su cupón del 100 %)",
  clientOver: (firstName: string, used: number, quota: number) =>
    `Tu cupo está lleno: con ${firstName} tendrías ${used} lugares ocupados de ${quota}.`,
  client: (used: number, quota: number) =>
    `Ocupará uno de los lugares de clientes: ${used} de ${quota}.`,
  skips: (name: string) => `También pasaría antes que ${name}.`,
  friendOver: (firstName: string, used: number, quota: number) =>
    `Los lugares de amigos están llenos: con ${firstName} tendrías ${used} lugares ocupados de ${quota}.`,
  friendPlace: (used: number, quota: number) =>
    `Ocupará uno de los lugares de amigos: ${used} de ${quota}. No cuenta en los de clientes.`,
  email: `Le enviaremos el correo para que continúe con su pago. Su lugar queda apartado ${OFFER_HOURS} horas.`,
  friendEmail: `Le enviaremos el correo para que continúe. Escribirá su cupón al pagar, en Stripe. Su lugar queda apartado ${OFFER_HOURS} horas.`,
  submit: "Admitir",
  submitOver: "Admitir de todos modos",
  done: (name: string, when: string) =>
    `Le avisamos a ${name}. Su lugar está apartado hasta el ${when}.`,
} as const;

export const INVITE_DIALOG = {
  title: "Invitar a un amigo",
  emailLabel: "Correo de tu amigo",
  place: (used: number, quota: number) =>
    `Le apartamos uno de los lugares de amigos: ${used} de ${quota}. Pasará directo al pago aunque no haya lugares para clientes.`,
  over: (used: number, quota: number) =>
    `Los lugares de amigos están llenos: con esta invitación tendrías ${used} lugares ocupados de ${quota}. Pasará directo al pago aunque no haya lugares para clientes.`,
  email: "Le enviaremos un correo con los pasos. Tú le das su cupón.",
  submit: "Invitar",
  submitOver: "Invitar de todos modos",
  done: (email: string) => `Invitamos a ${email}. No olvides darle su cupón.`,
} as const;

export const INVITATIONS = {
  title: "Amigos invitados",
  invitedOn: (date: string, signedUp: boolean) =>
    `Invitado el ${date}. ${signedUp ? "Todavía no paga." : "Aún no se inscribe."}`,
  remove: "Quitar",
  removeLabel: (email: string) => `Quitar la invitación de ${email}`,
  removeQuestion: (email: string) => `¿Quitar la invitación de ${email}? Su lugar queda libre.`,
  removeConfirm: "Sí, quitar",
  removed: (email: string) => `Quitamos la invitación de ${email}.`,
  notes: [
    "Cuando se inscriba y pague con su cupón, pasará de esta lista a tus clientes.",
    "Si quitas la invitación, su lugar queda libre.",
  ],
} as const;

export const QUOTA_DIALOG = {
  title: "Cambiar cupo",
  clients: "Clientes",
  friends: "Amigos",
  pin: "Tu PIN",
  note: "Si lo subes, avisaremos a las siguientes personas de la lista. Si lo bajas, nadie pierde su lugar: no entra nadie nuevo hasta que haya espacio.",
  invalid: "Escribe cuántos lugares hay, con números enteros.",
  submit: "Guardar cupo",
  done: (offered: number) =>
    offered === 0
      ? "Guardamos el cupo."
      : `Guardamos el cupo y avisamos a ${plural(offered, "persona", "personas")} de la lista.`,
} as const;
