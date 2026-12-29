/**
 * Filtros, búsqueda y orden de la lista de Clientes del panel (Fase 9, DECISIONS B20 c, A43).
 * Lógica pura, sin BD: la usan `panel-customers.service` en el servidor y la lista del panel en
 * el navegador, que filtra y busca mientras Ferro escribe sin volver a pedir la página.
 */

export const CUSTOMER_FILTERS = ["pendientes", "pruebas", "activos", "inactivos", "todos"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
export const DEFAULT_CUSTOMER_FILTER: CustomerFilter = "pendientes";

export function parseCustomerFilter(value: unknown): CustomerFilter {
  return CUSTOMER_FILTERS.includes(value as CustomerFilter)
    ? (value as CustomerFilter)
    : DEFAULT_CUSTOMER_FILTER;
}

export const MAX_CUSTOMER_QUERY_LENGTH = 100;

/** La búsqueda tal como se aplica: sin espacios a los lados y con un largo máximo. */
export function normalizeCustomerQuery(query: string | null | undefined): string {
  return (query ?? "").trim().slice(0, MAX_CUSTOMER_QUERY_LENGTH);
}

/** Lo mínimo que necesitan los filtros, la búsqueda y el orden. */
export type CustomerListItem = {
  fullName: string;
  email: string;
  active: boolean;
  pendingPlan: boolean;
  /** Qué tan urgente es su plan (mayor = primero), de `planUrgency`; solo ordena los pendientes. */
  planUrgency: number;
  /** Días hábiles esperando sus pruebas iniciales; `null` si no se esperan (Fase 13). */
  testsWaitingDays: number | null;
  /** Fin del mes pagado vigente o del último, en milisegundos. */
  coverageEndTime: number;
};

const IN_FILTER: Record<CustomerFilter, (item: CustomerListItem) => boolean> = {
  pendientes: (item) => item.pendingPlan,
  pruebas: (item) => item.testsWaitingDays !== null,
  activos: (item) => item.active,
  inactivos: (item) => !item.active,
  todos: () => true,
};

/** Desde cuántos días hábiles de espera se resalta a quien no ha enviado sus pruebas (B21 f). */
export const TESTS_OVERDUE_BUSINESS_DAYS = 5;

export function testsOverdue(waitingDays: number): boolean {
  return waitingDays >= TESTS_OVERDUE_BUSINESS_DAYS;
}

/** Minúsculas y sin acentos, para buscar "jose" y encontrar "José". */
export function searchable(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * ¿Coincide con la búsqueda? Cada palabra debe aparecer en el nombre o el correo, en cualquier
 * orden y aunque esté a medias: "ana gar" encuentra a "Ana María García".
 */
export function matchesCustomerQuery(item: CustomerListItem, query: string): boolean {
  const words = searchable(normalizeCustomerQuery(query)).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${searchable(item.fullName)} ${searchable(item.email)}`;
  return words.every((word) => haystack.includes(word));
}

/** Cuántos clientes de cada filtro coinciden con la búsqueda. */
export function countCustomers(
  items: CustomerListItem[],
  query = "",
): Record<CustomerFilter, number> {
  const matching = items.filter((item) => matchesCustomerQuery(item, query));
  return Object.fromEntries(
    CUSTOMER_FILTERS.map((filter) => [filter, matching.filter(IN_FILTER[filter]).length]),
  ) as Record<CustomerFilter, number>;
}

/** Los clientes del filtro que coinciden con la búsqueda, lo más urgente primero. */
export function selectCustomers<T extends CustomerListItem>(
  items: T[],
  filter: CustomerFilter,
  query = "",
): T[] {
  return items
    .filter((item) => IN_FILTER[filter](item) && matchesCustomerQuery(item, query))
    .sort(compareFor(filter));
}

function compareFor(filter: CustomerFilter) {
  const byName = (a: CustomerListItem, b: CustomerListItem) =>
    a.fullName.localeCompare(b.fullName, "es");
  switch (filter) {
    case "pendientes":
      return (a: CustomerListItem, b: CustomerListItem) =>
        b.planUrgency - a.planUrgency || byName(a, b);
    case "pruebas":
      return (a: CustomerListItem, b: CustomerListItem) =>
        (b.testsWaitingDays ?? 0) - (a.testsWaitingDays ?? 0) || byName(a, b);
    case "activos":
      return (a: CustomerListItem, b: CustomerListItem) =>
        a.coverageEndTime - b.coverageEndTime || byName(a, b);
    case "inactivos":
      return (a: CustomerListItem, b: CustomerListItem) =>
        b.coverageEndTime - a.coverageEndTime || byName(a, b);
    case "todos":
      return byName;
  }
}

/** URL de la lista con un filtro y una búsqueda (la búsqueda solo si hay). */
export function customerListHref(filter: CustomerFilter, query: string): string {
  const params = new URLSearchParams({ filtro: filter });
  const q = normalizeCustomerQuery(query);
  if (q) params.set("q", q);
  return `/panel/clientes?${params.toString()}`;
}
