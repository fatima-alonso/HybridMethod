import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";

import { EditCustomer } from "@/components/panel/EditCustomer";
import { LatestBlockActions, RegisterDelivery } from "@/components/panel/PlanBlockActions";
import { RequestInitialTests } from "@/components/panel/RequestInitialTests";
import { buttonSecondary } from "@/components/shared/styles";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { ResultsTable } from "@/components/tests/ResultsTable";
import { PANEL_TESTS } from "@/content/initial-tests";
import {
  PANEL_CUSTOMER,
  PANEL_CUSTOMERS,
  PANEL_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PAYMENT_TYPE_LABELS,
  planStatusLabel,
  SUBSCRIPTION_STATUS_LABELS,
  testsWaitingLabel,
} from "@/content/panel";
import { formatDateString } from "@/content/plan-delivery";
import { PANEL_RENEWAL } from "@/content/renewal";
import { getPhoneCountryOptions, splitE164 } from "@/lib/phone";
import type { PanelTestResult } from "@/services/initial-tests.service";
import {
  getPanelCustomer,
  type PanelCustomerDetail,
  type PanelPeriod,
  type PanelPlanBlock,
} from "@/services/panel-customers.service";
import type { PanelRenewal, PanelRenewalReminder } from "@/services/renewal-reminder.service";
import { formatBusinessDate, formatPrice } from "@/utils/format";
import { testsOverdue } from "@/utils/panel-customer-list";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { requirePanelPageSession } from "../../../_lib/session";

export const metadata: Metadata = { title: PANEL_META.customerTitle };

/**
 * `GET /panel/clientes/[id]` (SDD §7.9): contacto, planes entregados, estado de la suscripción,
 * meses pagados y pagos. Desde aquí se editan los datos de contacto (Fase 15), se registran, corrigen y quitan las entregas del plan, y se
 * envía el plan en PDF. Exige la sesión del panel.
 */
export default function PanelCustomerPage({ params }: PageProps<"/panel/clientes/[id]">) {
  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/panel/clientes"
        className="text-sm text-bone/80 underline-offset-4 hover:text-volt hover:underline"
      >
        ← {PANEL_CUSTOMER.back}
      </Link>
      <Suspense fallback={<p className="mt-8 text-bone/70">Cargando…</p>}>
        <Customer params={params} />
      </Suspense>
    </div>
  );
}

async function Customer({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  await requirePanelPageSession({ customerId: id });

  let customer: PanelCustomerDetail | null;
  try {
    customer = await getPanelCustomer(id);
  } catch (error) {
    console.error(
      "[panel.cliente] No se pudo leer la ficha:",
      error instanceof Error ? error.name : "error desconocido",
    );
    return <p className="mt-8 text-bone/85">{PANEL_CUSTOMERS.unavailable}</p>;
  }
  if (!customer) {
    return <p className="mt-8 text-lg text-bone/85">{PANEL_CUSTOMER.notFound}</p>;
  }

  return (
    <div className="mt-6 space-y-12">
      <header className="space-y-4">
        <h1 className="text-5xl break-words sm:text-6xl">{customer.fullName}</h1>
        <StatusBadges customer={customer} />
      </header>

      <Section title={PANEL_CUSTOMER.contactTitle}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
          <Item label={PANEL_CUSTOMER.labels.email}>{customer.email}</Item>
          <Item label={PANEL_CUSTOMER.labels.whatsapp}>{customer.whatsapp}</Item>
          <Item label={PANEL_CUSTOMER.labels.since}>{formatBusinessDate(customer.createdAt)}</Item>
        </dl>
        <a
          href={buildWhatsAppLink(customer.whatsapp.replace(/^\+/, ""))}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-5 w-full sm:w-auto ${buttonSecondary}`}
        >
          <WhatsAppIcon className="size-5" />
          {PANEL_CUSTOMER.whatsappButton}
        </a>
        <EditCustomer
          customerId={customer.id}
          fullName={customer.fullName}
          whatsapp={splitE164(customer.whatsapp)}
          countries={getPhoneCountryOptions()}
        />
      </Section>

      <InitialTestsSection customer={customer} />

      <DeliveriesSection customer={customer} />

      {customer.subscriptions.length > 0 ? (
        <Section title={PANEL_CUSTOMER.subscriptionsTitle}>
          <ul className="space-y-3">
            {customer.subscriptions.map((subscription) => (
              <li key={subscription.id} className="border-2 border-bone/15 p-4">
                <p className="font-semibold">
                  {SUBSCRIPTION_STATUS_LABELS[subscription.status]} · {subscription.programName}
                </p>
                <p className="mt-1 text-sm text-bone/75">
                  {[
                    subscription.reference,
                    subscription.currentPeriodEnd
                      ? PANEL_CUSTOMER.currentPeriodEnd(
                          formatBusinessDate(subscription.currentPeriodEnd),
                        )
                      : null,
                    subscription.cancelAtPeriodEnd ? PANEL_CUSTOMER.cancelAtPeriodEnd : null,
                    subscription.hasDiscount ? PANEL_CUSTOMER.withDiscount : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {customer.renewal ? <RenewalSection renewal={customer.renewal} /> : null}

      <Section title={PANEL_CUSTOMER.periodsTitle}>
        <ul className="space-y-4">
          {customer.periods.map((period) => (
            <PeriodCard key={period.id} period={period} />
          ))}
        </ul>
      </Section>

      <Section title={PANEL_CUSTOMER.paymentsTitle}>
        {customer.payments.length === 0 ? (
          <p className="text-bone/75">{PANEL_CUSTOMER.noPayments}</p>
        ) : (
          <ul className="divide-y divide-bone/10 border-y border-bone/10">
            {customer.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
              >
                <span>
                  <span className="font-semibold">
                    {formatPrice(payment.amount as `${number}`, payment.currency)}
                  </span>
                  <span className="text-bone/75">
                    {" "}
                    · {PAYMENT_METHOD_LABELS[payment.method]} · {payment.reference}
                  </span>
                  {payment.discountAmount ? (
                    <span className="block text-sm text-bone/70">
                      {PANEL_CUSTOMER.discount(
                        formatPrice(payment.discountAmount as `${number}`, payment.currency),
                        payment.promotionCode,
                      )}
                    </span>
                  ) : null}
                </span>
                <span className="text-sm text-bone/75">
                  {PAYMENT_STATUS_LABELS[payment.status]} · {formatBusinessDate(payment.date)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {customer.pendingContracts.length > 0 ? (
        <Section title={PANEL_CUSTOMER.pendingContractsTitle}>
          <ul className="space-y-1 text-bone/85">
            {customer.pendingContracts.map((contract) => (
              <li key={contract.reference}>
                {PANEL_CUSTOMER.pendingContract(contract.reference, contract.programName)}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

/**
 * Planes entregados y el formulario del siguiente. Si el cliente necesita plan, "Registrar entrega" va
 * primero; con un plan en curso, solo un enlace debajo de ese plan (DECISIONS A44). El formulario
 * cambia de lugar dentro de la misma lista, con su `key`, para no perder su aviso al guardar.
 */
function DeliveriesSection({ customer }: { customer: PanelCustomerDetail }) {
  const { blocks, tests } = customer;
  const early = customer.plan?.kind === "covered";
  const register = (
    <li key="register" className="space-y-4">
      <RegisterDelivery
        customerId={customer.id}
        customerEmail={customer.email}
        latestBlockId={blocks[0]?.id ?? null}
        planNotSent={Boolean(blocks[0]?.email.problem)}
        highlighted={customer.pendingPlan}
        early={early}
        testResults={tests.results[0] ? <TestsForDelivery result={tests.results[0]} /> : null}
        {...customer.newDelivery}
      />
    </li>
  );
  const items = blocks.map((block) => (
    <BlockCard key={block.id} block={block} customerEmail={customer.email} />
  ));
  items.splice(early ? 1 : 0, 0, register);
  return (
    <Section title={PANEL_CUSTOMER.blocksTitle}>
      <ul className="space-y-4">{items}</ul>
      {blocks.length === 0 ? <p className="text-bone/75">{PANEL_CUSTOMER.noBlocks}</p> : null}
    </Section>
  );
}

const RENEWAL_NOTES = {
  opted_out: PANEL_RENEWAL.optedOut,
  pending_transfer: PANEL_RENEWAL.pendingTransfer,
  before_launch: PANEL_RENEWAL.beforeLaunch,
} as const;

/** Recordatorios de renovación (Fase 16, RF-29): cuáles salieron, cuál sigue y si pidió no recibirlos. */
function RenewalSection({ renewal }: { renewal: PanelRenewal }) {
  return (
    <Section title={PANEL_RENEWAL.title}>
      {renewal.note ? (
        <p className="border-l-4 border-volt pl-4">{RENEWAL_NOTES[renewal.note]}</p>
      ) : null}
      {renewal.reminders.length > 0 ? (
        <ul className="divide-y divide-bone/10 border-y border-bone/10">
          {renewal.reminders.map((reminder) => (
            <li key={reminder.kind} className="py-3">
              {PANEL_RENEWAL.kinds[reminder.kind]} ·{" "}
              <span
                className={reminder.state === "sent" ? "font-semibold text-volt" : "text-bone/75"}
              >
                {renewalReminderLabel(reminder)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function renewalReminderLabel(reminder: PanelRenewalReminder): string {
  switch (reminder.state) {
    case "sent":
      return PANEL_RENEWAL.sent(formatBusinessDate(reminder.at));
    case "scheduled":
      return PANEL_RENEWAL.scheduled(formatDateString(reminder.on));
    default:
      return PANEL_RENEWAL[reminder.state];
  }
}

/** Pruebas iniciales (Fases 12 y 13, RF-27): si se esperan, las enviadas y el botón para pedirlas. */
function InitialTestsSection({ customer }: { customer: PanelCustomerDetail }) {
  const { pending, open, canEmail, results } = customer.tests;
  const [latest, ...earlier] = results;
  // Sin mes vigente no se pueden pedir: la sección solo aparece si hay algo que mostrar.
  if (!customer.active && !latest) return null;
  return (
    <Section title={PANEL_TESTS.title}>
      {pending ? (
        <p className="border-l-4 border-volt pl-4">
          {PANEL_TESTS.pending(pending.programName, formatBusinessDate(pending.requestedAt))}
          {pending.hasProgress ? ` ${PANEL_TESTS.pendingWithProgress}` : null}
          {pending.reminderSentAt
            ? ` ${PANEL_TESTS.reminded(formatBusinessDate(pending.reminderSentAt))}`
            : null}
          {open ? null : ` ${PANEL_TESTS.pendingWithoutLink}`}
        </p>
      ) : null}
      {latest ? (
        <ul className="space-y-4">
          <li className="border-2 border-bone/15 p-5">
            <h3 className="text-2xl">
              {latest.programName}
              <span className="ml-3 text-base text-volt">{PANEL_TESTS.latest}</span>
            </h3>
            <TestResult result={latest} />
          </li>
          {earlier.map((result) => (
            <li key={result.id} className="border-2 border-bone/15 p-5">
              <details>
                <summary className="cursor-pointer font-semibold">
                  {PANEL_TESTS.forDelivery(
                    result.programName,
                    formatBusinessDate(result.submittedAt),
                  )}
                </summary>
                <TestResult result={result} />
              </details>
            </li>
          ))}
        </ul>
      ) : pending ? null : (
        <p className="text-bone/75">{PANEL_TESTS.empty}</p>
      )}
      {customer.active ? (
        <RequestInitialTests
          customerId={customer.id}
          customerEmail={customer.email}
          open={open}
          waiting={Boolean(pending)}
          canEmail={canEmail}
        />
      ) : null}
    </Section>
  );
}

function TestResult({ result }: { result: PanelTestResult }) {
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-bone/75">
        {PANEL_TESTS.submittedOn(formatBusinessDate(result.submittedAt))}
        {result.correctedAt
          ? `, ${PANEL_TESTS.correctedOn(formatBusinessDate(result.correctedAt))}`
          : null}
      </p>
      <ResultsTable rows={result.rows} />
      {result.comment ? (
        <p className="break-words whitespace-pre-line">
          <span className="font-semibold">{PANEL_TESTS.comment}</span> {result.comment}
        </p>
      ) : null}
    </div>
  );
}

/** Las últimas pruebas, a la mano en el formulario de registrar la entrega. */
function TestsForDelivery({ result }: { result: PanelTestResult }) {
  return (
    <details className="border-2 border-bone/15 p-5">
      <summary className="cursor-pointer font-semibold">
        {PANEL_TESTS.forDelivery(result.programName, formatBusinessDate(result.submittedAt))}
      </summary>
      <TestResult result={result} />
    </details>
  );
}

function StatusBadges({ customer }: { customer: PanelCustomerDetail }) {
  const waitingDays = customer.testsWaitingDays;
  const badges: Array<string | null> = [
    customer.active ? PANEL_CUSTOMER.status.active : PANEL_CUSTOMER.status.inactive,
    customer.pendingPlan ? PANEL_CUSTOMER.status.pendingPlan : null,
  ];
  return (
    <ul className="flex flex-wrap gap-2">
      {badges
        .filter((badge): badge is string => Boolean(badge))
        .map((badge) => (
          <li
            key={badge}
            className={`px-3 py-1 font-display text-base font-semibold tracking-wide uppercase ${
              badge === PANEL_CUSTOMER.status.pendingPlan
                ? "bg-volt text-ink"
                : "border-2 border-bone/30"
            }`}
          >
            {badge}
          </li>
        ))}
      {waitingDays !== null ? (
        <li
          className={
            testsOverdue(waitingDays)
              ? "self-center bg-volt px-3 py-1 font-semibold text-ink"
              : "self-center px-1 text-bone/85"
          }
        >
          {testsWaitingLabel(waitingDays)}
        </li>
      ) : null}
      {customer.plan && !(waitingDays !== null && customer.plan.kind === "none") ? (
        <li className="self-center px-1 text-bone/85">{planStatusLabel(customer.plan)}</li>
      ) : null}
    </ul>
  );
}

function BlockCard({ block, customerEmail }: { block: PanelPlanBlock; customerEmail: string }) {
  const { sent, problem } = block.email;
  return (
    <li
      className={`space-y-3 border-2 p-5 ${block.phase === "current" ? "border-volt" : "border-bone/15"}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-2xl">
          {block.programName}
          {block.phase ? (
            <span
              className={`ml-3 text-base ${block.phase === "ended" ? "text-bone/60" : "text-volt"}`}
            >
              {PANEL_CUSTOMER.blockPhase[block.phase]}
            </span>
          ) : null}
        </h3>
        <span className="text-sm text-bone/70">
          {PANEL_CUSTOMER.periodLabel(block.monthNumber, block.reference)}
        </span>
      </div>
      {block.endsOn && block.weeks ? (
        <p className="text-bone/85">
          {PANEL_CUSTOMER.period(formatDateString(block.startsOn), formatDateString(block.endsOn))}
        </p>
      ) : (
        <p className="font-semibold text-volt">{PANEL_CUSTOMER.blockNoDuration}</p>
      )}
      <p className="text-sm text-bone/75">
        {[
          PANEL_CUSTOMER.blockDeliveredOn(formatDateString(block.deliveredOn)),
          block.weeks ? PANEL_CUSTOMER.blockWeeks(block.weeks) : null,
          block.correction && block.noticeOn
            ? PANEL_CUSTOMER.blockNotice(formatDateString(block.noticeOn))
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {sent ? (
        <p className="text-sm break-words text-bone/75">
          {PANEL_CUSTOMER.planSent(formatBusinessDate(sent.at), sent.fileName)}
        </p>
      ) : null}
      {block.correction && problem ? (
        <p className="border-l-4 border-volt pl-4 font-semibold text-volt">
          {sent && problem === "failed"
            ? PANEL_CUSTOMER.planResendFailed
            : PANEL_CUSTOMER.planEmailProblem[problem]}
        </p>
      ) : null}
      {block.correction && !block.weeks ? (
        <p className="text-sm text-bone/75">{PANEL_CUSTOMER.blockCompleteDuration}</p>
      ) : null}
      {block.correction ? (
        <LatestBlockActions
          blockId={block.id}
          deliveredOn={block.deliveredOn}
          weeks={block.weeks}
          customerEmail={customerEmail}
          planSent={Boolean(sent)}
          planNotSent={Boolean(problem)}
          {...block.correction}
        />
      ) : null}
    </li>
  );
}

function PeriodCard({ period }: { period: PanelPeriod }) {
  const tag = period.current
    ? PANEL_CUSTOMER.current
    : period.upcoming
      ? PANEL_CUSTOMER.upcoming
      : null;
  return (
    <li className={`space-y-3 border-2 p-5 ${period.current ? "border-volt" : "border-bone/15"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-2xl">
          {period.programName}
          {tag ? <span className="ml-3 text-base text-volt">{tag}</span> : null}
        </h3>
        <span className="text-sm text-bone/70">
          {PANEL_CUSTOMER.periodLabel(period.monthNumber, period.reference)}
        </span>
      </div>
      <p className="text-bone/85">
        {PANEL_CUSTOMER.period(
          formatBusinessDate(period.startDate),
          formatBusinessDate(period.endDate),
        )}
      </p>
      <p className="text-sm text-bone/75">
        {[
          PANEL_CUSTOMER.paidAt(formatBusinessDate(period.paidAt)),
          PAYMENT_TYPE_LABELS[period.paymentType],
          formatPrice(period.amount as `${number}`, period.currency),
        ].join(" · ")}
      </p>
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-3xl">{title}</h2>
      {children}
    </section>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-sm text-bone/70 sm:text-base">{label}</dt>
      <dd className="font-semibold break-words">{children}</dd>
    </div>
  );
}
