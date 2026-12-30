/**
 * Errores de negocio de `services/`. Los Route Handlers los traducen a respuestas HTTP
 * (SDD §10) sin exponer detalles internos.
 */
export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends ServiceError {
  constructor(entity: string, id: string) {
    super(`${entity} no encontrado: ${id}`, "not_found");
  }
}

/** El correo nuevo ya es de otro cliente (`customers.email` es UNIQUE). */
export class EmailInUseError extends ServiceError {
  constructor() {
    super("El correo nuevo ya pertenece a otro cliente.", "email_in_use");
  }
}

/** Correo inválido o igual al actual (el mensaje es el de la validación del formulario). */
export class InvalidEmailError extends ServiceError {
  constructor(message: string) {
    super(message, "invalid_email");
  }
}

/** Stripe no pudo cambiar los datos del cliente: tampoco se cambiaron en la BD (DECISIONS A35, A50). */
export class StripeCustomerUpdateError extends ServiceError {
  constructor(
    reason: string,
    /** Tipo del error de Stripe para el log, sin su mensaje (puede traer el correo). */
    public readonly stripeErrorName: string = "not_configured",
  ) {
    super(`No se cambió nada: ${reason}`, "stripe_customer_update_failed");
  }
}

export class InvalidContractTransitionError extends ServiceError {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {
    super(`Transición de contrato no permitida: ${from} → ${to}`, "invalid_transition");
  }
}

export class ProgramUnavailableError extends ServiceError {
  constructor(slug: string) {
    super(`El programa no existe o no está activo: ${slug}`, "program_unavailable");
  }
}

export class InvalidServicePeriodError extends ServiceError {
  constructor(message: string) {
    super(message, "invalid_service_period");
  }
}

// ─── Confirmación de transferencias (Fase 4) ────────────────────────────────

/** Por qué un enlace de aprobación no se puede usar (SDD §10). */
export type TransferLinkProblem = "not_found" | "expired" | "used" | "invalidated";

export class TransferLinkUnavailableError extends ServiceError {
  constructor(
    public readonly reason: TransferLinkProblem,
    /** Referencia del contrato, si el token existe. */
    public readonly reference: string | null = null,
  ) {
    super(`El enlace de aprobación no se puede usar (${reason}).`, "transfer_link_unavailable");
  }
}

export class InvalidApprovalPinError extends ServiceError {
  constructor(
    /** Intentos que quedan antes de desactivar el enlace o bloquear la acción. */
    public readonly remainingAttempts: number,
  ) {
    super("PIN de aprobación incorrecto.", "invalid_pin");
  }
}

export class ContractNotPendingError extends ServiceError {
  constructor(
    public readonly reference: string,
    public readonly status: string,
  ) {
    super(
      `El contrato ${reference} ya no está pendiente de pago (${status}).`,
      "contract_not_pending",
    );
  }
}

/**
 * La transferencia que Ferro quiso confirmar ya no es la que veía: el cliente cambió de programa o de
 * forma de pago. Hay que volver a cargar la lista (DECISIONS A49).
 */
export class StaleTransferError extends ServiceError {
  constructor(public readonly reference: string) {
    super(`La transferencia ${reference} cambió desde que se mostró.`, "stale_transfer");
  }
}

// ─── Reglas de contratación (DECISIONS A20) ─────────────────────────────────

/** Resumen de un contrato pendiente que se le muestra a su dueño (correo verificado, RF-15). */
export type PendingContractSummary = {
  reference: string;
  programSlug: string;
  programName: string;
  paymentType: string;
  /** Decimal en texto, p. ej. "1200.00". */
  amount: string;
  currency: string;
};

export class PendingContractExistsError extends ServiceError {
  constructor(public readonly pending: PendingContractSummary) {
    super(
      `El cliente ya tiene un contrato pendiente (${pending.reference}).`,
      "pending_contract_exists",
    );
  }
}

export class SubscriptionActiveError extends ServiceError {
  constructor() {
    super("El cliente tiene una suscripción activa.", "subscription_active");
  }
}

/**
 * El cliente tiene un mes pagado (pago único o transferencia) que todavía no termina. Se cobra mes
 * con mes: el siguiente se paga a partir del día en que termina (DECISIONS A28).
 */
export class ActivePeriodError extends ServiceError {
  constructor(public readonly activeUntil: Date) {
    super("El cliente tiene un mes pagado que todavía no termina.", "active_period");
  }
}

/** El cliente retomó un pendiente de pago con tarjeta desde el flujo de transferencia. */
export class PendingNotTransferError extends ServiceError {
  constructor(public readonly reference: string) {
    super(`El pendiente ${reference} no es por transferencia.`, "pending_not_transfer");
  }
}

/** El cliente retomó, desde el pago con tarjeta, un pendiente de otra modalidad. */
export class PendingNotCardError extends ServiceError {
  constructor(
    public readonly reference: string,
    public readonly paymentType: string,
  ) {
    super(`El pendiente ${reference} es de otra modalidad (${paymentType}).`, "pending_not_card");
  }
}

// ─── Stripe (Fase 5) ────────────────────────────────────────────────────────

export type PaymentsUnavailableReason =
  /** Falta `STRIPE_SECRET_KEY` (solo desarrollo). */
  | "not_configured"
  /** El programa no tiene Price de Stripe (`npm run stripe:sync`). */
  | "price_missing"
  /** El Price de Stripe no coincide con el precio de la BD (SDD §5.3, §10). */
  | "price_mismatch"
  /** Stripe no respondió o rechazó la solicitud. */
  | "stripe_error";

/** No se puede cobrar con tarjeta ahora: el cliente puede pagar por transferencia. */
export class PaymentsUnavailableError extends ServiceError {
  constructor(
    public readonly reason: PaymentsUnavailableReason,
    detail?: string,
  ) {
    super(
      `El pago con tarjeta no está disponible (${reason})${detail ? `: ${detail}` : ""}.`,
      "payments_unavailable",
    );
  }
}

// ─── Portal de la suscripción (Fase 7, DECISIONS A21, A33) ──────────────────

/**
 * El cliente de la sesión no tiene una suscripción que se pueda administrar. Se usa igual exista o
 * no el cliente, para no revelar qué correos están registrados (SDD §7.7).
 */
export class SubscriptionNotFoundError extends ServiceError {
  constructor() {
    super("No hay una suscripción que administrar para este correo.", "subscription_not_found");
  }
}

/** Stripe no está configurado o no pudo crear la sesión del portal. */
export class PortalUnavailableError extends ServiceError {
  constructor(reason: "not_configured" | "stripe_error") {
    super(`El portal de la suscripción no está disponible (${reason}).`, "portal_unavailable");
  }
}

// ─── Entrega del plan (DECISIONS A19) ───────────────────────────────────────

export class InvalidDeliveryDateError extends ServiceError {
  constructor(public readonly reason: "future" | "before_payment" | "before_previous") {
    super(`Fecha de entrega inválida (${reason}).`, "invalid_delivery_date");
  }
}

/**
 * El bloque sobre el que se quiso actuar ya no es el más reciente del cliente (se registró otro o
 * se quitó desde otra pestaña): hay que volver a cargar la ficha (DECISIONS A44).
 */
export class StalePlanBlockError extends ServiceError {
  constructor() {
    super("El bloque ya no es el más reciente del cliente.", "stale_block");
  }
}

// ─── Envío del plan en PDF (Fase 11, DECISIONS A45) ─────────────────────────

/** Demasiados PIN incorrectos: esa acción se bloquea un rato; el resto del panel sigue (A45, A49). */
export class PanelPinLockedError extends ServiceError {
  constructor(public readonly retryAfterSeconds: number) {
    super("La acción está bloqueada por PIN incorrectos.", "pin_locked");
  }
}

/** A una entrega anterior a la Fase 10 le falta la duración: el correo no tendría sus fechas. */
export class PlanBlockWithoutDurationError extends ServiceError {
  constructor() {
    super("El bloque no tiene duración.", "missing_duration");
  }
}

// ─── Pruebas iniciales (Fase 12, DECISIONS A47) ─────────────────────────────

/** El enlace de las pruebas no existe o venció (al cliente se le dice lo mismo). */
export class TestsLinkUnavailableError extends ServiceError {
  constructor() {
    super("El enlace de las pruebas no se puede usar.", "tests_link_unavailable");
  }
}

// ─── Recordatorios de renovación (Fase 16, DECISIONS A51) ───────────────────

/** El enlace para dejar de recibirlos no existe o venció (al cliente se le dice lo mismo). */
export class RenewalLinkUnavailableError extends ServiceError {
  constructor() {
    super("El enlace de los recordatorios no se puede usar.", "renewal_link_unavailable");
  }
}

// ─── Cupo y lista de espera (Fase 17, DECISIONS A53) ────────────────────────

/** No hay lugar para este cliente: no se guardó nada y se le ofrece la lista de espera. */
export class NoPlaceError extends ServiceError {
  constructor(
    /** Lo que eligió, si ya estaba en la lista. Solo se le muestra a su dueño (correo verificado). */
    public readonly waiting: {
      programSlug: string;
      programName: string;
      paymentType: string;
    } | null,
  ) {
    super("No hay lugares disponibles.", "no_place");
  }
}

/** Ya tiene un lugar: no hace falta que espere en la lista, ni que Ferro lo invite. */
export class AlreadyHasPlaceError extends ServiceError {
  constructor() {
    super("Ya tiene un lugar.", "already_has_place");
  }
}

/** El enlace del lugar apartado no existe, venció o ya se usó (al cliente se le dice lo mismo). */
export class OfferUnavailableError extends ServiceError {
  constructor() {
    super("El lugar apartado ya no está disponible.", "offer_unavailable");
  }
}

/** La lista cambió desde que Ferro la vio: ya no está en espera, o la invitación ya no existe. */
export class StaleWaitlistError extends ServiceError {
  constructor() {
    super("La lista de espera cambió desde que se mostró.", "stale_waitlist");
  }
}

/** El cupo se llenó mientras Ferro veía la ventana, que no se lo advirtió. */
export class QuotaFullError extends ServiceError {
  constructor() {
    super("El cupo está lleno.", "quota_full");
  }
}

/** Ese correo no se puede invitar: ya está invitado o ya está en la lista. */
export class CannotInviteError extends ServiceError {
  constructor(public readonly reason: "already_invited" | "in_waitlist") {
    super(`No se puede invitar ese correo (${reason}).`, "cannot_invite");
  }
}

/** No hay datos guardados del cliente de la sesión. */
export class SavedDataMissingError extends ServiceError {
  constructor() {
    super("El cliente no tiene datos guardados.", "saved_data_missing");
  }
}

/** Los resultados no son válidos o están incompletos; `fields` trae un mensaje por campo. */
export class InvalidTestResultsError extends ServiceError {
  constructor(public readonly fields: Record<string, string>) {
    super("Los resultados de las pruebas no son válidos.", "invalid_test_results");
  }
}

/** Ya no se pueden cambiar: el cliente recibió su plan, o el avance llegó después del envío. */
export class InitialTestsClosedError extends ServiceError {
  constructor(public readonly reason: "plan_delivered" | "already_submitted") {
    super(`Las pruebas ya no se pueden cambiar así (${reason}).`, "tests_closed");
  }
}

/** Las pruebas se piden para el programa del mes vigente, y el cliente no tiene uno. */
export class NoCurrentMonthError extends ServiceError {
  constructor() {
    super("El cliente no tiene un mes pagado vigente.", "no_current_month");
  }
}

/**
 * La sesión de Checkout del pendiente ya se pagó (o el pago asíncrono sigue en proceso) y Stripe
 * todavía no avisa: no se abre otra para no cobrar dos veces.
 */
export class CheckoutInProgressError extends ServiceError {
  constructor(public readonly reference: string) {
    super(`El pago de ${reference} ya está en proceso.`, "payment_in_progress");
  }
}
