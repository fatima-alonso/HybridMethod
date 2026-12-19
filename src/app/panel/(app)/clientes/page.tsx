import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import {
  CUSTOMER_FILTER_LABELS,
  PANEL_CUSTOMERS,
  PANEL_META,
  PAYMENT_TYPE_LABELS,
} from "@/content/panel";
import {
  CUSTOMER_FILTERS,
  listPanelCustomers,
  parseCustomerFilter,
  type CustomerFilter,
  type PanelCustomerList,
  type PanelCustomerRow,
} from "@/services/panel-customers.service";
import { formatBusinessDate } from "@/utils/format";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { requirePanelPageSession } from "../../_lib/session";

export const metadata: Metadata = { title: PANEL_META.customersTitle };

/**
 * `GET /panel/clientes?filtro=…&q=…` (SDD §7.9, DECISIONS B20 c): Pendientes de plan, Activos,
 * Inactivos y Todos, con búsqueda por nombre o correo. Exige la sesión del panel.
 */
export default function PanelCustomersPage({ searchParams }: PageProps<"/panel/clientes">) {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-5xl sm:text-6xl">{PANEL_CUSTOMERS.title}</h1>
      <Suspense fallback={<p className="mt-8 text-bone/70">Cargando…</p>}>
        <Customers searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function Customers({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  await requirePanelPageSession();
  const params = await searchParams;
  const filter = parseCustomerFilter(firstValue(params.filtro));
  const query = firstValue(params.q) ?? "";

  let list: PanelCustomerList;
  try {
    list = await listPanelCustomers({ filter, query });
  } catch (error) {
    console.error(
      "[panel.clientes] No se pudo leer la lista:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="mt-8 text-bone/85">{PANEL_CUSTOMERS.unavailable}</p>;
  }

  return (
    <>
      <FilterTabs current={list.filter} counts={list.counts} query={list.query} />
      <SearchForm filter={list.filter} query={list.query} />
      {list.rows.length === 0 ? (
        <p className="mt-10 text-lg text-bone/80">
          {list.query ? PANEL_CUSTOMERS.noResults(list.query) : PANEL_CUSTOMERS.empty[list.filter]}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-bone/10 border-y border-bone/10">
          {list.rows.map((row) => (
            <CustomerRow key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

function hrefFor(filter: CustomerFilter, query: string): string {
  const params = new URLSearchParams({ filtro: filter });
  if (query) params.set("q", query);
  return `/panel/clientes?${params.toString()}`;
}

function FilterTabs({
  current,
  counts,
  query,
}: {
  current: CustomerFilter;
  counts: Record<CustomerFilter, number>;
  query: string;
}) {
  return (
    <nav aria-label="Filtros" className="-mx-5 mt-8 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-2">
        {CUSTOMER_FILTERS.map((filter) => (
          <li key={filter}>
            <Link
              href={hrefFor(filter, query)}
              aria-current={filter === current ? "page" : undefined}
              className="flex items-center gap-2 border-2 border-bone/20 px-4 py-2 font-display text-lg font-semibold tracking-wide uppercase hover:border-bone aria-[current=page]:border-volt aria-[current=page]:bg-volt aria-[current=page]:text-ink"
            >
              {CUSTOMER_FILTER_LABELS[filter]}
              <span className="text-base tabular-nums opacity-80">{counts[filter]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function SearchForm({ filter, query }: { filter: CustomerFilter; query: string }) {
  return (
    <form
      method="get"
      action="/panel/clientes"
      role="search"
      className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <input type="hidden" name="filtro" value={filter} />
      <div className="flex-1">
        <label htmlFor="panel-search" className="sr-only">
          {PANEL_CUSTOMERS.searchLabel}
        </label>
        <input
          id="panel-search"
          name="q"
          type="search"
          defaultValue={query}
          maxLength={100}
          placeholder={PANEL_CUSTOMERS.searchPlaceholder}
          className="block w-full border-2 border-bone/25 bg-ink px-4 py-3 text-lg text-bone focus:border-volt focus:outline-none"
        />
      </div>
      <div className="flex gap-3">
        <button
          type="submit"
          className="border-2 border-bone px-5 py-3 font-display text-lg font-bold tracking-wide uppercase hover:bg-bone hover:text-ink"
        >
          {PANEL_CUSTOMERS.search}
        </button>
        {query ? (
          <Link
            href={hrefFor(filter, "")}
            className="self-center text-sm underline underline-offset-4 hover:text-volt"
          >
            {PANEL_CUSTOMERS.clearSearch}
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function PlanBadge({ row }: { row: PanelCustomerRow }) {
  if (!row.active) {
    return <span className="text-sm text-bone/60">{PANEL_CUSTOMERS.inactive}</span>;
  }
  if (row.pendingPlan) {
    return (
      <span className="inline-block bg-volt px-2 py-1 text-sm font-semibold text-ink">
        {PANEL_CUSTOMERS.waiting(row.businessDaysWaiting ?? 0)}
      </span>
    );
  }
  return <span className="text-sm text-bone/70">{PANEL_CUSTOMERS.delivered}</span>;
}

function CustomerRow({ row }: { row: PanelCustomerRow }) {
  const end = formatBusinessDate(row.coverageEnd);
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
        href={buildWhatsAppLink(row.whatsapp.replace(/^\+/, ""))}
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
          {row.active ? PANEL_CUSTOMERS.coverageEnds(end) : PANEL_CUSTOMERS.coverageEnded(end)}
        </span>
        <span className="lg:col-start-5 lg:row-start-1">
          <PlanBadge row={row} />
        </span>
      </div>
    </li>
  );
}
