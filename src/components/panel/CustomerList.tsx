"use client";

import Link from "next/link";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";

import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { CUSTOMER_FILTER_LABELS, PANEL_CUSTOMERS, PAYMENT_TYPE_LABELS } from "@/content/panel";
import type { PaymentType } from "@/generated/prisma/enums";
import {
  countCustomers,
  CUSTOMER_FILTERS,
  customerListHref,
  MAX_CUSTOMER_QUERY_LENGTH,
  normalizeCustomerQuery,
  selectCustomers,
  testsOverdue,
  type CustomerFilter,
  type CustomerListItem,
} from "@/utils/panel-customer-list";

/** Un cliente de la lista, ya listo para mostrarse (sin `Date`, que el servidor ya formateó). */
export type CustomerListEntry = CustomerListItem & {
  id: string;
  programName: string;
  paymentType: PaymentType;
  coverageEndLabel: string;
  /** Cómo va su plan; `null` si está inactivo. */
  planLabel: string | null;
  /** Cuánto lleva sin enviar sus pruebas iniciales; `null` si no se esperan. */
  testsLabel: string | null;
  whatsappHref: string;
};

type Props = {
  /** Todos los clientes que pagaron alguna vez; los filtros y la búsqueda se aplican aquí. */
  customers: CustomerListEntry[];
  initialFilter: CustomerFilter;
  initialQuery: string;
};

/**
 * Lista de Clientes del panel (Fase 9, DECISIONS B20 c, A43). El servidor manda a todos los
 * clientes una vez; los filtros y la búsqueda se aplican aquí, al momento, mientras Ferro escribe
 * (por nombre o correo, palabras a medias y sin acentos), sin volver a pedir la página. La URL se
 * actualiza (`?filtro=…&q=…`) para que recargar o volver de una ficha conserve la vista.
 *
 * Sin JavaScript sigue funcionando: las pestañas son enlaces y la búsqueda un formulario GET que
 * el servidor filtra.
 */
export function CustomerList({ customers, initialFilter, initialQuery }: Props) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState(initialQuery);
  // Si el servidor manda una lista nueva (otra navegación), se toma su filtro y su búsqueda.
  const [source, setSource] = useState(customers);
  if (source !== customers) {
    setSource(customers);
    setFilter(initialFilter);
    setQuery(initialQuery);
  }

  const deferredQuery = useDeferredValue(query);
  const counts = useMemo(
    () => countCustomers(customers, deferredQuery),
    [customers, deferredQuery],
  );
  const rows = useMemo(
    () => selectCustomers(customers, filter, deferredQuery),
    [customers, filter, deferredQuery],
  );
  const trimmed = normalizeCustomerQuery(deferredQuery);

  useEffect(() => {
    const href = customerListHref(filter, deferredQuery);
    if (`${window.location.pathname}${window.location.search}` !== href) {
      window.history.replaceState(window.history.state, "", href);
    }
  }, [filter, deferredQuery]);

  function selectFilter(event: MouseEvent<HTMLAnchorElement>, next: CustomerFilter) {
    // Ctrl/Cmd + clic o clic con la rueda: que el navegador abra la pestaña nueva.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setFilter(next);
  }

  return (
    <>
      <nav aria-label="Filtros" className="-mx-5 mt-8 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-2">
          {CUSTOMER_FILTERS.map((item) => (
            <li key={item}>
              <Link
                href={customerListHref(item, query)}
                onClick={(event) => selectFilter(event, item)}
                aria-current={item === filter ? "page" : undefined}
                className="flex items-center gap-2 border-2 border-bone/20 px-4 py-2 font-display text-lg font-semibold tracking-wide uppercase hover:border-bone aria-[current=page]:border-volt aria-[current=page]:bg-volt aria-[current=page]:text-ink"
              >
                {CUSTOMER_FILTER_LABELS[item]}
                <span className="text-base tabular-nums opacity-80">{counts[item]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form
        method="get"
        action="/panel/clientes"
        role="search"
        onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}
        className="mt-5"
      >
        <input type="hidden" name="filtro" value={filter} />
        <label htmlFor="panel-search" className="sr-only">
          {PANEL_CUSTOMERS.searchLabel}
        </label>
        <div className="relative">
          <input
            id="panel-search"
            name="q"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={MAX_CUSTOMER_QUERY_LENGTH}
            placeholder={PANEL_CUSTOMERS.searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="block w-full border-2 border-bone/25 bg-ink py-3 pr-12 pl-4 text-lg text-bone focus:border-volt focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                document.getElementById("panel-search")?.focus();
              }}
              aria-label={PANEL_CUSTOMERS.clearSearch}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-bone/50 hover:text-volt focus-visible:text-volt"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : null}
        </div>
      </form>

      <p role="status" className="sr-only">
        {trimmed ? PANEL_CUSTOMERS.resultCount(rows.length) : ""}
      </p>

      {rows.length === 0 ? (
        <p className="mt-10 text-lg text-bone/80">
          {trimmed ? PANEL_CUSTOMERS.noResults(trimmed) : PANEL_CUSTOMERS.empty[filter]}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-bone/10 border-y border-bone/10">
          {rows.map((row) => (
            <CustomerRow key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

const highlight = "inline-block bg-volt px-2 py-1 text-sm font-semibold text-ink";

function PlanBadge({ row }: { row: CustomerListEntry }) {
  if (!row.active) {
    return <span className="text-sm text-bone/60">{PANEL_CUSTOMERS.inactive}</span>;
  }
  if (row.pendingPlan) return <span className={highlight}>{row.planLabel}</span>;
  if (row.testsWaitingDays !== null) {
    return (
      <span className={testsOverdue(row.testsWaitingDays) ? highlight : "text-sm text-bone/85"}>
        {row.testsLabel}
      </span>
    );
  }
  return <span className="text-sm text-bone/70">{row.planLabel}</span>;
}

function CustomerRow({ row }: { row: CustomerListEntry }) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-4 lg:grid-cols-[minmax(0,2.2fr)_1fr_1fr_1.3fr_1.4fr_auto]">
      <Link
        href={`/panel/clientes/${row.id}`}
        aria-label={PANEL_CUSTOMERS.viewCustomer(row.fullName)}
        className="group min-w-0"
      >
        <span className="block truncate text-lg font-semibold group-hover:text-volt">
          {row.fullName}
        </span>
        <span className="block truncate text-sm text-bone/70">{row.email}</span>
      </Link>
      <a
        href={row.whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={PANEL_CUSTOMERS.openWhatsApp(row.fullName)}
        className="col-start-2 row-start-1 inline-flex size-11 items-center justify-center border-2 border-bone/20 hover:border-volt hover:text-volt lg:col-start-6"
      >
        <WhatsAppIcon className="size-5" />
      </a>
      <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-bone/80 lg:contents">
        <span className="lg:col-start-2 lg:row-start-1 lg:text-base">{row.programName}</span>
        <span className="lg:col-start-3 lg:row-start-1 lg:text-base">
          {PAYMENT_TYPE_LABELS[row.paymentType]}
        </span>
        <span className="lg:col-start-4 lg:row-start-1 lg:text-base">
          {row.active
            ? PANEL_CUSTOMERS.coverageEnds(row.coverageEndLabel)
            : PANEL_CUSTOMERS.coverageEnded(row.coverageEndLabel)}
        </span>
        <span className="lg:col-start-5 lg:row-start-1">
          <PlanBadge row={row} />
        </span>
      </div>
    </li>
  );
}
