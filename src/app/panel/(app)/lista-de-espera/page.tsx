import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { WaitlistPanel } from "@/components/panel/WaitlistPanel";
import { PANEL_CUSTOMERS } from "@/content/panel";
import { PANEL_WAITLIST } from "@/content/panel-waitlist";
import { WAITLIST_PAYMENT_LABELS } from "@/content/places";
import { getPanelWaitlist, type PanelWaitlist } from "@/services/panel-waitlist.service";
import { formatDeadline, formatShortDate } from "@/utils/format";

import { requirePanelPageSession } from "../../_lib/session";

export const metadata: Metadata = { title: PANEL_WAITLIST.metaTitle };

/**
 * `GET /panel/lista-de-espera` (Fase 17, SDD §7.9, DECISIONS A53): lugares ocupados y apartados, la lista
 * en orden y los amigos invitados. Exige la sesión del panel. Abrirla no cambia nada.
 */
export default function PanelWaitlistPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<p className="text-bone/70">Cargando…</p>}>
        <Waitlist />
      </Suspense>
    </div>
  );
}

async function Waitlist() {
  await connection();
  await requirePanelPageSession({ section: "lista" });
  let waitlist: PanelWaitlist;
  try {
    waitlist = await getPanelWaitlist();
  } catch (error) {
    console.error(
      "[panel.lista-de-espera] No se pudo leer la lista:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="text-bone/85">{PANEL_CUSTOMERS.unavailable}</p>;
  }
  const { places, rows, invitations } = waitlist;
  return (
    <WaitlistPanel
      quota={places.quota}
      places={places.list.map(({ kind, state, name }) => ({ kind, state, name }))}
      entries={rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        programName: row.programName,
        paymentLabel: WAITLIST_PAYMENT_LABELS[row.paymentType],
        since: formatShortDate(row.joinedAt),
        offer: row.offer && { kind: row.offer.kind, until: formatDeadline(row.offer.expiresAt) },
      }))}
      invitations={invitations.map(({ id, email, name, invitedAt }) => ({
        id,
        email,
        signedUp: name !== null,
        since: formatShortDate(invitedAt),
      }))}
    />
  );
}
