import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { TransferList, type TransferListEntry } from "@/components/panel/TransferList";
import { PANEL_CUSTOMERS, PANEL_META, PANEL_TRANSFERS } from "@/content/panel";
import {
  listPanelTransfers,
  parseTransferFilter,
  TRANSFER_FILTERS,
  TRANSFER_HISTORY_DAYS,
  type PanelConfirmedTransfer,
  type PanelTransferRow,
  type PanelTransfers,
} from "@/services/panel-transfers.service";
import { formatBusinessDate } from "@/utils/format";
import { panelCustomerPath, PANEL_TRANSFERS_PATH } from "@/utils/panel-links";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { requirePanelPageSession } from "../../_lib/session";

export const metadata: Metadata = { title: PANEL_META.transfersTitle };

/**
 * `GET /panel/transferencias?estado=…` (Fase 14, SDD §7.9, DECISIONS B20 b, A49): Por confirmar,
 * Vencidas y Confirmadas. Exige la sesión del panel. Abrirla no confirma nada: confirmar es un POST
 * explícito con el PIN.
 */
export default function PanelTransfersPage({ searchParams }: PageProps<"/panel/transferencias">) {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-5xl sm:text-6xl">{PANEL_TRANSFERS.title}</h1>
      <Suspense fallback={<p className="mt-8 text-bone/70">Cargando…</p>}>
        <Transfers searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Transfers({
  searchParams,
}: Pick<PageProps<"/panel/transferencias">, "searchParams">) {
  await connection();
  await requirePanelPageSession({ section: "transferencias" });
  const filter = parseTransferFilter((await searchParams).estado);

  let transfers: PanelTransfers;
  try {
    transfers = await listPanelTransfers();
  } catch (error) {
    console.error(
      "[panel.transferencias] No se pudo leer la lista:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="mt-8 text-bone/85">{PANEL_CUSTOMERS.unavailable}</p>;
  }

  const counts = {
    pendientes: transfers.pending.length,
    vencidas: transfers.expired.length,
    confirmadas: transfers.confirmed.length,
  };
  const hint =
    filter === "pendientes"
      ? PANEL_TRANSFERS.hint.pendientes
      : PANEL_TRANSFERS.hint[filter](TRANSFER_HISTORY_DAYS);
  const empty = <p className="mt-10 text-lg text-bone/80">{PANEL_TRANSFERS.empty[filter]}</p>;

  return (
    <>
      <nav aria-label="Filtros" className="-mx-5 mt-8 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-2">
          {TRANSFER_FILTERS.map((item) => (
            <li key={item}>
              <Link
                href={
                  item === "pendientes"
                    ? PANEL_TRANSFERS_PATH
                    : `${PANEL_TRANSFERS_PATH}?estado=${item}`
                }
                aria-current={item === filter ? "page" : undefined}
                className="flex items-center gap-2 border-2 border-bone/20 px-4 py-2 font-display text-lg font-semibold tracking-wide uppercase hover:border-bone aria-[current=page]:border-volt aria-[current=page]:bg-volt aria-[current=page]:text-ink"
              >
                {PANEL_TRANSFERS.filters[item]}
                <span className="text-base tabular-nums opacity-80">{counts[item]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p className="mt-5 text-bone/75">{hint}</p>
      {filter === "confirmadas" ? (
        transfers.confirmed.length === 0 ? (
          empty
        ) : (
          <ul className="mt-6 divide-y divide-bone/10 border-y border-bone/10">
            {transfers.confirmed.map((transfer) => (
              <ConfirmedRow key={transfer.paymentId} transfer={transfer} />
            ))}
          </ul>
        )
      ) : (
        <TransferList
          key={filter}
          transfers={(filter === "vencidas" ? transfers.expired : transfers.pending).map(toEntry)}
          empty={empty}
        />
      )}
    </>
  );
}

function toEntry(row: PanelTransferRow): TransferListEntry {
  return {
    contractId: row.contractId,
    reference: row.reference,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    profileHref: row.hasProfile ? panelCustomerPath(row.customerId) : null,
    whatsappHref: buildWhatsAppLink(row.whatsapp.replace(/^\+/, "")),
    programSlug: row.programSlug,
    programName: row.programName,
    amount: row.amount,
    amountLabel: row.amountLabel,
    waitingLabel: PANEL_TRANSFERS.waiting(row.daysWaiting),
    requestedLabel: PANEL_TRANSFERS.requestedOn(formatBusinessDate(row.requestedAt)),
  };
}

function ConfirmedRow({ transfer }: { transfer: PanelConfirmedTransfer }) {
  return (
    <li className="grid gap-x-6 gap-y-2 py-4 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1.4fr] lg:items-center">
      <Link href={panelCustomerPath(transfer.customerId)} className="group min-w-0">
        <span className="block truncate text-lg font-semibold group-hover:text-volt">
          {transfer.customerName}
        </span>
        <span className="block truncate text-sm text-bone/70">{transfer.customerEmail}</span>
      </Link>
      <span className="font-mono text-sm">{transfer.reference}</span>
      <span>
        <span className="font-semibold">{transfer.amountLabel}</span>
        <span className="block text-sm text-bone/70">{transfer.programName}</span>
      </span>
      <span className="text-sm text-bone/80">
        {PANEL_TRANSFERS.paidOn(formatBusinessDate(transfer.paidAt))}
      </span>
    </li>
  );
}
