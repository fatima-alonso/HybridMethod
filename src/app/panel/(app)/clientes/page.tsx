import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CustomerList, type CustomerListEntry } from "@/components/panel/CustomerList";
import { PANEL_CUSTOMERS, PANEL_META, planStatusLabel, testsWaitingLabel } from "@/content/panel";
import {
  listPanelCustomers,
  parseCustomerFilter,
  type PanelCustomerList,
} from "@/services/panel-customers.service";
import { formatBusinessDate } from "@/utils/format";
import { normalizeCustomerQuery } from "@/utils/panel-customer-list";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { requirePanelPageSession } from "../../_lib/session";

export const metadata: Metadata = { title: PANEL_META.customersTitle };

/**
 * `GET /panel/clientes?filtro=…&q=…` (SDD §7.9, DECISIONS B20 c): Pendientes de plan, Esperando
 * pruebas, Activos, Inactivos y Todos, con búsqueda por nombre o correo. Exige la sesión del panel. Manda a todos
 * los clientes una vez; `CustomerList` filtra y busca en el navegador mientras Ferro escribe.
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
  const query = normalizeCustomerQuery(firstValue(params.q));

  let list: PanelCustomerList;
  try {
    list = await listPanelCustomers({ filter: "todos" });
  } catch (error) {
    console.error(
      "[panel.clientes] No se pudo leer la lista:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="mt-8 text-bone/85">{PANEL_CUSTOMERS.unavailable}</p>;
  }

  const customers: CustomerListEntry[] = list.rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    active: row.active,
    pendingPlan: row.pendingPlan,
    planUrgency: row.planUrgency,
    testsWaitingDays: row.testsWaitingDays,
    testsLabel: row.testsWaitingDays === null ? null : testsWaitingLabel(row.testsWaitingDays),
    planLabel: row.plan ? planStatusLabel(row.plan) : null,
    coverageEndTime: row.coverageEndTime,
    coverageEndLabel: formatBusinessDate(row.coverageEnd),
    programName: row.programName,
    paymentType: row.paymentType,
    whatsappHref: buildWhatsAppLink(row.whatsapp.replace(/^\+/, "")),
  }));

  return <CustomerList customers={customers} initialFilter={filter} initialQuery={query} />;
}
