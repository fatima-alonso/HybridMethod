"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { postJson, type ApiResult } from "@/components/checkout/api";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { useHydrated } from "@/components/shared/useHydrated";
import { inputClass } from "@/components/transfer/styles";
import {
  ADMIT_DIALOG,
  INVITATIONS,
  INVITE_DIALOG,
  PANEL_WAITLIST,
  placesSummary,
  QUOTA_DIALOG,
} from "@/content/panel-waitlist";
import { panelInviteSchema, panelQuotaSchema } from "@/lib/validations";
import type { Place, Quota } from "@/services/places.service";
import { formatDeadline } from "@/utils/format";
import { panelLoginPath } from "@/utils/panel-links";

type PanelPlace = Pick<Place, "kind" | "state" | "name">;
export type WaitlistRow = {
  id: string;
  name: string;
  email: string;
  programName: string;
  paymentLabel: string;
  since: string;
  offer: { kind: Place["kind"]; until: string } | null;
};
export type InvitationRow = { id: string; email: string; signedUp: boolean; since: string };

type Props = {
  quota: Quota;
  places: PanelPlace[];
  entries: WaitlistRow[];
  invitations: InvitationRow[];
};

type Open = { form: "invite" | "quota" } | { form: "admit" | "remove"; id: string } | null;

/**
 * Lista de espera del panel (Fase 17, DECISIONS A53, maqueta `lista-de-espera-propuesta.png`). Cada
 * acción se confirma en su ventana; "Cancelar" no envía nada. Al terminar, se vuelve a leer la lista.
 */
export function WaitlistPanel({ quota, places, entries, invitations }: Props) {
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();
  const hydrated = useHydrated();

  const clients = places.filter((place) => place.kind === "client");
  const friends = places.filter((place) => place.kind === "friend");
  const waiting = entries.filter((entry) => !entry.offer);

  function show(next: Open) {
    setNotice(null);
    setProblem(null);
    setOpen(next);
  }
  const actions: FormActions = {
    onCancel: () => show(null),
    onDone: (message) => {
      setOpen(null);
      setNotice(message);
      router.refresh();
    },
    onOutdated: (message) => {
      // Lo que veía Ferro ya no es así: se cierra la ventana y se muestra lo actual.
      setOpen(null);
      setProblem(message);
      router.refresh();
    },
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-5xl sm:text-6xl">{PANEL_WAITLIST.title}</h1>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => show({ form: "invite" })}
            className={buttonSecondary}
          >
            {PANEL_WAITLIST.invite}
          </button>
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => show({ form: "quota" })}
            className={buttonSecondary}
          >
            {PANEL_WAITLIST.changeQuota}
          </button>
        </div>
      </div>
      <p role="status" className={notice ? "mt-6 border-2 border-volt p-5 font-semibold" : ""}>
        {notice}
      </p>
      <p role="alert" className={problem ? "mt-6 border-2 border-volt p-5 font-semibold" : ""}>
        {problem}
      </p>

      {open?.form === "invite" ? (
        <InviteForm used={friends.length} quota={quota.friends} actions={actions} />
      ) : null}
      {open?.form === "quota" ? <QuotaForm quota={quota} actions={actions} /> : null}

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <PlacesCard
          title={PANEL_WAITLIST.clients}
          places={clients}
          quota={quota.clients}
          free={PANEL_WAITLIST.free}
        />
        <PlacesCard
          title={PANEL_WAITLIST.friends}
          places={friends}
          quota={quota.friends}
          free={PANEL_WAITLIST.freeFriends}
        />
      </div>

      {entries.length === 0 ? (
        <p className="mt-10 text-lg text-bone/80">{PANEL_WAITLIST.empty}</p>
      ) : (
        <div className="mt-10">
          <div
            aria-hidden="true"
            className={`hidden border-b border-bone/20 pb-3 text-sm text-bone/70 ${ROW_GRID}`}
          >
            <span>{PANEL_WAITLIST.columns.customer}</span>
            <span>{PANEL_WAITLIST.columns.choice}</span>
            <span>{PANEL_WAITLIST.columns.since}</span>
            <span>{PANEL_WAITLIST.columns.status}</span>
          </div>
          <ul className="divide-y divide-bone/10 border-b border-bone/10">
            {entries.map((entry) => (
              <li key={entry.id} className="py-5">
                <div className={`grid gap-3 ${ROW_GRID}`}>
                  <div className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{entry.name}</span>
                    <span className="block truncate text-sm text-bone/70">{entry.email}</span>
                  </div>
                  <div>
                    {entry.programName}
                    <span className="block text-sm text-bone/70">{entry.paymentLabel}</span>
                  </div>
                  <div>
                    <span className="text-sm text-bone/70 lg:hidden">
                      {PANEL_WAITLIST.columns.since}{" "}
                    </span>
                    {entry.since}
                  </div>
                  <div>
                    {entry.offer ? (
                      <>
                        <span className="font-semibold text-volt">
                          {PANEL_WAITLIST.offered[entry.offer.kind]}
                        </span>
                        <span className="block text-sm text-bone/70">
                          {PANEL_WAITLIST.offerUntil(entry.offer.until)}
                        </span>
                      </>
                    ) : (
                      <>
                        {PANEL_WAITLIST.waiting}
                        {entry.id === waiting[0]?.id ? (
                          <span className="block text-sm text-bone/70">{PANEL_WAITLIST.next}</span>
                        ) : null}
                      </>
                    )}
                  </div>
                  {entry.offer || isOpen(open, "admit", entry.id) ? null : (
                    <button
                      type="button"
                      disabled={!hydrated}
                      onClick={() => show({ form: "admit", id: entry.id })}
                      aria-label={PANEL_WAITLIST.admitLabel(entry.name)}
                      className={buttonPrimary}
                    >
                      {PANEL_WAITLIST.admit}
                    </button>
                  )}
                </div>
                {isOpen(open, "admit", entry.id) && !entry.offer ? (
                  <AdmitForm
                    entry={entry}
                    skipped={waiting[0] && waiting[0].id !== entry.id ? waiting[0].name : null}
                    used={{ clients: clients.length, friends: friends.length }}
                    quota={quota}
                    actions={actions}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      {invitations.length > 0 ? (
        <section aria-labelledby="invitations-title" className="mt-12">
          <h2 id="invitations-title" className="text-3xl">
            {INVITATIONS.title}
          </h2>
          <ul className="mt-4 divide-y divide-bone/10 border-y border-bone/10">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="py-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="block truncate font-semibold">{invitation.email}</span>
                    <span className="block text-sm text-bone/70">
                      {INVITATIONS.invitedOn(invitation.since, invitation.signedUp)}
                    </span>
                  </div>
                  {isOpen(open, "remove", invitation.id) ? null : (
                    <button
                      type="button"
                      disabled={!hydrated}
                      onClick={() => show({ form: "remove", id: invitation.id })}
                      aria-label={INVITATIONS.removeLabel(invitation.email)}
                      className={buttonSecondary}
                    >
                      {INVITATIONS.remove}
                    </button>
                  )}
                </div>
                {isOpen(open, "remove", invitation.id) ? (
                  <RemoveForm invitation={invitation} actions={actions} />
                ) : null}
              </li>
            ))}
          </ul>
          {INVITATIONS.notes.map((note) => (
            <p key={note} className="mt-3 text-bone/75">
              {note}
            </p>
          ))}
        </section>
      ) : null}
    </>
  );
}

const ROW_GRID =
  "lg:grid lg:grid-cols-[minmax(0,2fr)_1.3fr_1fr_1.5fr_8rem] lg:items-center lg:gap-4";

function isOpen(open: Open, form: "admit" | "remove", id: string): boolean {
  return open?.form === form && "id" in open && open.id === id;
}

// ─── Lugares ────────────────────────────────────────────────────────────────

const STRIPED =
  "bg-[repeating-linear-gradient(135deg,var(--color-volt)_0_5px,transparent_5px_10px)]";
const BAR_CLASS: Record<Place["state"], string> = {
  active: "bg-volt",
  renewing: "border-2 border-volt bg-volt/40",
  invited: STRIPED,
  offered: STRIPED,
  transfer: STRIPED,
  paying: STRIPED,
};

function PlacesCard({
  title,
  places,
  quota,
  free,
}: {
  title: string;
  places: PanelPlace[];
  quota: number;
  free: (count: number) => string;
}) {
  const left = quota - places.length;
  return (
    <section className="border-2 border-bone/20 p-5">
      <h2 className="font-sans text-base font-normal tracking-normal normal-case">{title}</h2>
      <p className="mt-1 font-display text-3xl font-bold">
        {PANEL_WAITLIST.places(places.length, quota)}
      </p>
      <div aria-hidden="true" className="mt-3 flex gap-1.5">
        {places.map((place, index) => (
          <span key={index} className={`h-3 min-w-0 flex-1 ${BAR_CLASS[place.state]}`} />
        ))}
        {Array.from({ length: Math.max(0, left) }, (_, index) => (
          <span key={`free-${index}`} className="h-3 min-w-0 flex-1 border-2 border-bone/30" />
        ))}
      </div>
      {places.length > 0 ? (
        <p className="mt-3 text-sm text-bone/75">{placesSummary(places)}</p>
      ) : null}
      {left > 0 ? <p className="mt-1 text-sm text-bone/75">{free(left)}</p> : null}
    </section>
  );
}

// ─── Ventanas ───────────────────────────────────────────────────────────────

type FormActions = {
  onCancel: () => void;
  onDone: (message: string) => void;
  onOutdated: (message: string) => void;
};

/** Envío común: sesión vencida, lista que cambió y errores. */
function useSubmit(actions: FormActions) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function submit<T>(url: string, body: object, done: (data: T) => string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result: ApiResult<T> = await postJson<T>(url, body);
    setBusy(false);
    if (result.ok) {
      actions.onDone(done(result.data));
      return;
    }
    if (result.status === 401) {
      router.replace(panelLoginPath({ section: "lista" }));
      return;
    }
    const message =
      result.status === 0
        ? PANEL_WAITLIST.networkError
        : result.message || PANEL_WAITLIST.genericError;
    if (result.error === "stale_waitlist" || result.error === "quota_full") {
      actions.onOutdated(message);
    } else {
      setError(message);
    }
  }
  return { busy, error, setError, submit };
}

function Dialog({
  title,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <form
      method="post"
      noValidate
      aria-labelledby={id}
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        onSubmit();
      }}
      className="mt-5 space-y-4 border-2 border-volt bg-ink-soft p-5"
    >
      <h3 id={id} className="text-3xl break-words">
        {title}
      </h3>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} aria-busy={busy} className={buttonPrimary}>
          {busy ? PANEL_WAITLIST.busy : submitLabel}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={buttonSecondary}>
          {PANEL_WAITLIST.cancel}
        </button>
      </div>
      <p role="alert" className="min-h-5 text-sm font-semibold text-volt">
        {error ?? ""}
      </p>
    </form>
  );
}

function AdmitForm({
  entry,
  skipped,
  used,
  quota,
  actions,
}: {
  entry: WaitlistRow;
  /** A quién se adelantaría, si no es su turno. */
  skipped: string | null;
  used: Quota;
  quota: Quota;
  actions: FormActions;
}) {
  const [friend, setFriend] = useState(false);
  const { busy, error, submit } = useSubmit(actions);
  const firstName = entry.name.split(/\s+/)[0]!;
  const after = (friend ? used.friends : used.clients) + 1;
  const limit = friend ? quota.friends : quota.clients;
  const over = after > limit;
  const place = friend
    ? over
      ? ADMIT_DIALOG.friendOver(firstName, after, limit)
      : ADMIT_DIALOG.friendPlace(after, limit)
    : over
      ? ADMIT_DIALOG.clientOver(firstName, after, limit)
      : ADMIT_DIALOG.client(after, limit);

  return (
    <Dialog
      title={ADMIT_DIALOG.title(entry.name)}
      submitLabel={over ? ADMIT_DIALOG.submitOver : ADMIT_DIALOG.submit}
      busy={busy}
      error={error}
      onCancel={actions.onCancel}
      onSubmit={() =>
        submit<{ expiresAt: string }>(
          "/api/panel/waitlist/admit",
          { entryId: entry.id, friend, confirmOver: over },
          ({ expiresAt }) => ADMIT_DIALOG.done(entry.name, formatDeadline(new Date(expiresAt))),
        )
      }
    >
      <label className="flex items-center gap-3 font-semibold">
        <input
          type="checkbox"
          autoFocus
          checked={friend}
          onChange={(event) => setFriend(event.target.checked)}
          className="size-5 shrink-0 accent-volt"
        />
        {ADMIT_DIALOG.friend}
      </label>
      <p aria-live="polite">
        {place}
        {skipped && !friend ? ` ${ADMIT_DIALOG.skips(skipped)}` : ""}
      </p>
      <p className="text-bone/85">{friend ? ADMIT_DIALOG.friendEmail : ADMIT_DIALOG.email}</p>
    </Dialog>
  );
}

function InviteForm({
  used,
  quota,
  actions,
}: {
  used: number;
  quota: number;
  actions: FormActions;
}) {
  const [email, setEmail] = useState("");
  const { busy, error, setError, submit } = useSubmit(actions);
  const id = useId();
  const over = used + 1 > quota;

  function onSubmit() {
    const parsed = panelInviteSchema.safeParse({ email, confirmOver: over });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? PANEL_WAITLIST.genericError);
      return;
    }
    submit("/api/panel/waitlist/invite", parsed.data, () => INVITE_DIALOG.done(parsed.data.email));
  }

  return (
    <Dialog
      title={INVITE_DIALOG.title}
      submitLabel={over ? INVITE_DIALOG.submitOver : INVITE_DIALOG.submit}
      busy={busy}
      error={error}
      onCancel={actions.onCancel}
      onSubmit={onSubmit}
    >
      <div>
        <label htmlFor={id} className="font-semibold">
          {INVITE_DIALOG.emailLabel}
        </label>
        <input
          id={id}
          type="email"
          autoComplete="off"
          autoFocus
          maxLength={254}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          className={inputClass}
        />
      </div>
      <p>{over ? INVITE_DIALOG.over(used + 1, quota) : INVITE_DIALOG.place(used + 1, quota)}</p>
      <p className="text-bone/85">{INVITE_DIALOG.email}</p>
    </Dialog>
  );
}

function RemoveForm({ invitation, actions }: { invitation: InvitationRow; actions: FormActions }) {
  const { busy, error, submit } = useSubmit(actions);
  return (
    <Dialog
      title={INVITATIONS.remove}
      submitLabel={INVITATIONS.removeConfirm}
      busy={busy}
      error={error}
      onCancel={actions.onCancel}
      onSubmit={() =>
        submit("/api/panel/waitlist/uninvite", { invitationId: invitation.id }, () =>
          INVITATIONS.removed(invitation.email),
        )
      }
    >
      <p className="break-words">{INVITATIONS.removeQuestion(invitation.email)}</p>
    </Dialog>
  );
}

function QuotaForm({ quota, actions }: { quota: Quota; actions: FormActions }) {
  const [clients, setClients] = useState(String(quota.clients));
  const [friends, setFriends] = useState(String(quota.friends));
  const [pin, setPin] = useState("");
  const { busy, error, setError, submit } = useSubmit(actions);
  const id = useId();

  async function onSubmit() {
    if (!/^\d+$/.test(clients.trim()) || !/^\d+$/.test(friends.trim())) {
      setError(QUOTA_DIALOG.invalid);
      return;
    }
    const parsed = panelQuotaSchema.safeParse({
      clients: Number(clients),
      friends: Number(friends),
      pin,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? PANEL_WAITLIST.genericError);
      return;
    }
    await submit<{ offered: number }>("/api/panel/waitlist/quota", parsed.data, ({ offered }) =>
      QUOTA_DIALOG.done(offered),
    );
    setPin("");
  }

  const fields = [
    { name: "clients", label: QUOTA_DIALOG.clients, value: clients, set: setClients },
    { name: "friends", label: QUOTA_DIALOG.friends, value: friends, set: setFriends },
    { name: "pin", label: QUOTA_DIALOG.pin, value: pin, set: setPin },
  ] as const;

  return (
    <Dialog
      title={QUOTA_DIALOG.title}
      submitLabel={QUOTA_DIALOG.submit}
      busy={busy}
      error={error}
      onCancel={actions.onCancel}
      onSubmit={onSubmit}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {fields.map(({ name, label, value, set }) => (
          <div key={name}>
            <label htmlFor={`${id}-${name}`} className="font-semibold">
              {label}
            </label>
            <input
              id={`${id}-${name}`}
              name={name}
              type={name === "pin" ? "password" : "text"}
              inputMode="numeric"
              autoComplete="off"
              maxLength={name === "pin" ? 12 : 3}
              value={value}
              onChange={(event) => {
                set(event.target.value);
                setError(null);
              }}
              className={inputClass}
            />
          </div>
        ))}
      </div>
      <p className="text-bone/85">{QUOTA_DIALOG.note}</p>
    </Dialog>
  );
}
