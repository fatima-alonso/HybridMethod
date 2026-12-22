import type { InitialTest, PlanBlock, Prisma } from "@/generated/prisma/client";
import { TEST_FIELD_KEYS } from "@/content/initial-tests";
import { isProgramSlug, type ProgramSlug } from "@/content/programs";
import { getConfig } from "@/lib/config";
import { generateToken, hashToken, isWellFormedToken } from "@/lib/crypto";
import { getPrisma, type Db } from "@/lib/prisma";
import { readTestGuide, type TestGuide } from "@/lib/test-guides";
import { businessDate, dbDateToDateString } from "@/utils/business-calendar";
import { formatBusinessDate } from "@/utils/format";
import {
  describeResults,
  parseTestInput,
  runDateRange,
  toTestInput,
  type RunDateRange,
  type TestInput,
  type TestResults,
  type TestRow,
} from "@/utils/initial-tests";
import { panelCustomerPath } from "@/utils/panel-links";
import { firstMonthOf } from "@/utils/service-period";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit, type AuditActor } from "./audit.service";
import { LIVE_BLOCKS } from "./delivery.service";
import { sendInitialTestsEmail, sendTestsRequestEmail } from "./email.service";
import {
  InitialTestsClosedError,
  InvalidTestResultsError,
  NoCurrentMonthError,
  NotFoundError,
  TestsLinkUnavailableError,
} from "./errors";
import type { RequestContext } from "./transfer.service";

/**
 * Pruebas iniciales (Fases 12 y 13, RF-27, DECISIONS B21, A47, A48, SDD §7.10). Se piden solas con el
 * pago (`createServicePeriod`); el recordatorio y el borrado están en `initial-tests-jobs.service`.
 *
 * - `requestInitialTests` y `emailInitialTests`: Ferro crea desde la ficha el enlace al formulario del
 *   programa vigente, para copiarlo o para mandárselo por correo al cliente.
 * - `getInitialTestsView`: lo que ve el cliente al abrir el enlace. Solo lectura.
 * - `saveInitialTestsDraft` y `submitInitialTests`: guardar avance, enviar y corregir. Al enviar o
 *   corregir, Ferro recibe un correo; si falla, los resultados quedan guardados y se ven en el panel.
 *
 * Se pueden cambiar hasta que el cliente recibe su plan: una entrega sin quitar, registrada después
 * de pedir las pruebas. Toda escritura bloquea la fila del cliente, igual que las entregas, así que
 * una corrección y el registro del plan se aplican una después de la otra.
 */

/** Vigencia del enlace: cubre el mes pagado en que se piden las pruebas. */
export const INITIAL_TEST_LINK_TTL_DAYS = 30;
const DAY_MS = 24 * 3600_000;

/** ¿Ya recibió el plan para el que se pidieron estas pruebas? */
export function planReceivedAfter(
  test: Pick<InitialTest, "createdAt">,
  liveBlocks: ReadonlyArray<Pick<PlanBlock, "recordedAt" | "deliveredOn">>,
): boolean {
  const requestedOn = businessDate(test.createdAt);
  // Las dos condiciones: una entrega vieja que se registra tarde no cierra las pruebas, y un plan
  // entregado el mismo día, antes de pedirlas, tampoco.
  return liveBlocks.some(
    (block) =>
      block.recordedAt.getTime() > test.createdAt.getTime() &&
      dbDateToDateString(block.deliveredOn) >= requestedOn,
  );
}

function programSlugOf(program: { slug: string }): ProgramSlug {
  if (!isProgramSlug(program.slug)) {
    throw new Error(`El programa ${program.slug} no tiene pruebas configuradas.`);
  }
  return program.slug;
}

async function lockCustomer(customerId: string, tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId}::uuid FOR UPDATE`;
}

// ─── Enlace y correo al cliente ─────────────────────────────────────────────

/** Lo que lleva un correo que pide las pruebas: el enlace personal y la guía del programa. */
export type TestsInvitation = {
  url: string;
  /** Vencimiento del enlace, ya formateado. */
  expiresOn: string;
  guide: TestGuide | null;
};

async function createLink(
  testId: string,
  audit: { actor: AuditActor; program: string; metadata: Record<string, string | boolean> },
  context: RequestContext,
  db: Db,
  now: Date,
): Promise<{ url: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + INITIAL_TEST_LINK_TTL_DAYS * DAY_MS);
  await db.initialTestLink.create({
    data: { initialTestId: testId, tokenHash: hashToken(token), expiresAt, createdAt: now },
  });
  await recordAudit(
    {
      action: "tests.link_created",
      actor: audit.actor,
      entityType: "InitialTest",
      entityId: testId,
      ip: context.ip,
      userAgent: context.userAgent,
      metadata: { program: audit.program, ...audit.metadata },
    },
    db,
  );
  return { url: `${getConfig().APP_URL}/pruebas/${token}`, expiresAt };
}

/** Enlace nuevo y guía para un correo automático: bienvenida, cambio de programa o recordatorio. */
export async function createTestsInvitation(
  testId: string,
  program: { slug: string },
  email: "welcome" | "program_change" | "reminder",
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<TestsInvitation> {
  const slug = programSlugOf(program);
  const link = await createLink(
    testId,
    { actor: "system", program: slug, metadata: { email } },
    {},
    db,
    now,
  );
  return {
    url: link.url,
    expiresOn: formatBusinessDate(link.expiresAt),
    guide: await readTestGuide(slug),
  };
}

// ─── Panel: pedir las pruebas ───────────────────────────────────────────────

/** Pruebas que tocan en el mes vigente: del mismo programa y pedidas desde su "Mes 1" (A48). */
export function currentTests<T extends Pick<InitialTest, "programId" | "createdAt">>(
  tests: readonly T[],
  firstMonth: { programId: string; paidAt: Date },
): T | null {
  return (
    tests
      .filter(
        (test) =>
          test.programId === firstMonth.programId &&
          test.createdAt.getTime() >= firstMonth.paidAt.getTime(),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
  );
}

export type InitialTestsRequest = { url: string; programName: string; expiresAt: Date };

async function requestLink(
  customerId: string,
  byEmail: boolean,
  context: RequestContext,
  db: ReturnType<typeof getPrisma>,
  now: Date,
) {
  return db.$transaction(async (tx) => {
    await lockCustomer(customerId, tx);
    const customer = await tx.customer.findUnique({
      where: { id: customerId },
      include: { planBlocks: LIVE_BLOCKS, initialTests: true },
    });
    if (!customer) throw new NotFoundError("Customer", customerId);
    const periods = await tx.servicePeriod.findMany({
      where: { contract: { customerId } },
      orderBy: { startDate: "desc" },
      include: { program: true },
    });
    const period = periods.find((each) => each.startDate <= now && now < each.endDate);
    if (!period) throw new NoCurrentMonthError();
    const slug = programSlugOf(period.program);

    const latest = currentTests(customer.initialTests, firstMonthOf(periods, period.id));
    const open = latest && !planReceivedAfter(latest, customer.planBlocks) ? latest : null;
    // El correo pide hacer las pruebas: a quien ya las envió no se le manda.
    if (byEmail && open?.submittedAt) throw new InitialTestsClosedError("already_submitted");
    const test =
      open ??
      (await tx.initialTest.create({
        data: { customerId, programId: period.programId, createdAt: now },
      }));
    if (test.cancelledAt) {
      await tx.initialTest.update({ where: { id: test.id }, data: { cancelledAt: null } });
    }
    const link = await createLink(
      test.id,
      {
        actor: "ferro",
        program: slug,
        metadata: { newRequest: !open, ...(byEmail ? { email: "request" } : {}) },
      },
      context,
      tx,
      now,
    );
    return { ...link, slug, programName: period.program.name, customer, testId: test.id };
  });
}

/**
 * Crea un enlace al formulario del programa del mes vigente. Si el cliente ya tiene unas pruebas
 * pedidas que todavía puede llenar o corregir, el enlace nuevo abre esas mismas (con su avance); los
 * enlaces anteriores siguen sirviendo. El token solo se conoce aquí: se guarda su hash.
 */
export async function requestInitialTests(
  input: { customerId: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<InitialTestsRequest> {
  const { url, programName, expiresAt } = await requestLink(
    input.customerId,
    false,
    context,
    db,
    now,
  );
  return { url, programName, expiresAt };
}

/**
 * "Enviar enlace por correo" en la ficha (Fase 13): crea un enlace y se lo manda al cliente con la
 * guía. Lanza `EmailDeliveryError` si el correo no salió. Sin PIN: solo le llega al propio cliente.
 */
export async function emailInitialTests(
  input: { customerId: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  const link = await requestLink(input.customerId, true, context, db, now);
  try {
    await sendTestsRequestEmail({
      kind: "request",
      to: link.customer.email,
      customerName: link.customer.fullName,
      programName: link.programName,
      tests: {
        url: link.url,
        expiresOn: formatBusinessDate(link.expiresAt),
        guide: await readTestGuide(link.slug),
      },
    });
  } catch (error) {
    await recordAudit(
      {
        action: "tests.request_failed",
        actor: "system",
        entityType: "InitialTest",
        entityId: link.testId,
        metadata: { reason: error instanceof Error ? error.name : "error desconocido" },
      },
      db,
    ).catch(() => undefined);
    throw error;
  }
}

/**
 * "Cancelar enlace": todos los enlaces vigentes del cliente dejan de servir desde este momento y sus
 * pruebas dejan de esperarse (sale de "Esperando pruebas" y se le puede entregar su plan sin ellas).
 * No borra el avance ni lo enviado: si después se crea otro enlace, abre las mismas pruebas.
 */
export async function cancelInitialTestLinks(
  input: { customerId: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockCustomer(input.customerId, tx);
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) throw new NotFoundError("Customer", input.customerId);
    const links = await tx.initialTestLink.updateMany({
      where: { initialTest: { customerId: customer.id }, expiresAt: { gt: now } },
      data: { expiresAt: now },
    });
    const waiting = await tx.initialTest.updateMany({
      where: { customerId: customer.id, submittedAt: null, cancelledAt: null },
      data: { cancelledAt: now },
    });
    if (links.count === 0 && waiting.count === 0) return;
    await recordAudit(
      {
        action: "tests.links_cancelled",
        actor: "ferro",
        entityType: "Customer",
        entityId: customer.id,
        ip: context.ip,
        userAgent: context.userAgent,
        metadata: { links: links.count },
      },
      tx,
    );
  });
}

// ─── Página del cliente ─────────────────────────────────────────────────────

/** Lo que recibe el navegador del cliente: nada de su correo, WhatsApp ni pagos. */
export type InitialTestsForm = {
  program: ProgramSlug;
  programName: string;
  firstName: string;
  /** `false` si ya recibió su plan: solo se muestra lo enviado. */
  editable: boolean;
  input: TestInput;
  rows: TestRow[];
  comment: string | null;
  submittedAt: Date | null;
  correctedAt: Date | null;
  range: RunDateRange;
  expiresAt: Date;
};

export type InitialTestsView =
  { state: "not_found" } | { state: "expired" } | { state: "found"; form: InitialTestsForm };

const LINK_INCLUDE = {
  initialTest: { include: { program: true, customer: { include: { planBlocks: LIVE_BLOCKS } } } },
} satisfies Prisma.InitialTestLinkInclude;

type FoundLink = Prisma.InitialTestLinkGetPayload<{ include: typeof LINK_INCLUDE }>;

async function findLink(token: string, db: Db): Promise<FoundLink | null> {
  if (!isWellFormedToken(token)) return null;
  return db.initialTestLink.findUnique({
    where: { tokenHash: hashToken(token) },
    include: LINK_INCLUDE,
  });
}

/** Resultados guardados (los escribe solo este servicio, ya validados). */
export function storedResults(test: Pick<InitialTest, "results">): TestResults {
  return test.results as TestResults;
}

function rangeFor(test: Pick<InitialTest, "submittedAt">, now: Date): RunDateRange {
  return runDateRange(businessDate(now), test.submittedAt ? businessDate(test.submittedAt) : null);
}

function toForm(link: FoundLink, test: InitialTest, now: Date): InitialTestsForm {
  const { customer, program } = link.initialTest;
  const results = storedResults(test);
  return {
    program: programSlugOf(program),
    programName: program.name,
    firstName: customer.fullName.split(" ")[0]!,
    editable: !planReceivedAfter(test, customer.planBlocks),
    input: toTestInput(results),
    rows: describeResults(results),
    comment: test.comment,
    submittedAt: test.submittedAt,
    correctedAt: test.correctedAt,
    range: rangeFor(test, now),
    expiresAt: link.expiresAt,
  };
}

export async function getInitialTestsView(
  token: string,
  db: Db = getPrisma(),
  now: Date = new Date(),
): Promise<InitialTestsView> {
  const link = await findLink(token, db);
  if (!link) return { state: "not_found" };
  if (link.expiresAt.getTime() <= now.getTime()) return { state: "expired" };
  return { state: "found", form: toForm(link, link.initialTest, now) };
}

export type InitialTestsInput = { token: string; results: TestInput; comment: string | null };

/** Ejecuta `change` con el cliente bloqueado, si el enlace vale y todavía no recibe su plan. */
async function withEditableTests<T>(
  token: string,
  db: ReturnType<typeof getPrisma>,
  now: Date,
  change: (tx: Prisma.TransactionClient, link: FoundLink) => Promise<T>,
): Promise<T> {
  const found = await findLink(token, db);
  if (!found || found.expiresAt.getTime() <= now.getTime()) throw new TestsLinkUnavailableError();
  return db.$transaction(async (tx) => {
    await lockCustomer(found.initialTest.customerId, tx);
    // Se vuelve a leer con el cliente bloqueado: pudo cambiar mientras se esperaba.
    const link = await findLink(token, tx);
    if (!link || link.expiresAt.getTime() <= now.getTime()) throw new TestsLinkUnavailableError();
    if (planReceivedAfter(link.initialTest, link.initialTest.customer.planBlocks)) {
      throw new InitialTestsClosedError("plan_delivered");
    }
    return change(tx, link);
  });
}

function parseOrThrow(link: FoundLink, input: InitialTestsInput, complete: boolean, now: Date) {
  const test = link.initialTest;
  const { results, errors } = parseTestInput(programSlugOf(test.program), input.results, {
    complete,
    range: rangeFor(test, now),
  });
  if (errors) throw new InvalidTestResultsError(errors);
  return results;
}

/** "Guardar avance": acepta campos vacíos. Ferro no recibe nada. */
export async function saveInitialTestsDraft(
  input: InitialTestsInput,
  db = getPrisma(),
  now: Date = new Date(),
): Promise<InitialTestsForm> {
  return withEditableTests(input.token, db, now, async (tx, link) => {
    // Otra pestaña ya las envió: un avance incompleto no debe pisar lo que Ferro ya tiene.
    if (link.initialTest.submittedAt) throw new InitialTestsClosedError("already_submitted");
    const updated = await tx.initialTest.update({
      where: { id: link.initialTestId },
      data: { results: parseOrThrow(link, input, false, now), comment: input.comment },
    });
    return toForm(link, updated, now);
  });
}

/** "Enviar resultados" (completos) o, si ya se enviaron, "Enviar corrección". */
export async function submitInitialTests(
  input: InitialTestsInput,
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
): Promise<InitialTestsForm> {
  const { form, notify } = await withEditableTests(input.token, db, now, async (tx, link) => {
    const before = link.initialTest;
    const results = parseOrThrow(link, input, true, now);
    const correction = before.submittedAt !== null;
    const previous = storedResults(before);
    const changed = TEST_FIELD_KEYS.filter((key) => previous[key] !== results[key]);
    const commentChanged = before.comment !== input.comment;
    // Doble clic, o "Enviar corrección" sin cambios: no hay nada que avisar.
    if (correction && changed.length === 0 && !commentChanged) {
      return { form: toForm(link, before, now), notify: null };
    }
    const updated = await tx.initialTest.update({
      where: { id: before.id },
      data: {
        status: "submitted",
        results,
        comment: input.comment,
        ...(correction ? { correctedAt: now } : { submittedAt: now }),
      },
    });
    await recordAudit(
      {
        action: correction ? "tests.corrected" : "tests.submitted",
        actor: `customer:${before.customerId}`,
        entityType: "InitialTest",
        entityId: before.id,
        ip: context.ip,
        userAgent: context.userAgent,
        // Qué cambió, sin los valores: la bitácora no se borra con los resultados.
        metadata: {
          program: before.program.slug,
          ...(correction ? { changedFields: changed, commentChanged } : {}),
        },
      },
      tx,
    );
    return {
      form: toForm(link, updated, now),
      notify: { link, test: updated, previous: correction ? previous : null },
    };
  });
  if (notify) await notifyFerro(notify, db);
  return form;
}

/** Aviso a Ferro. Un fallo se registra y nunca afecta lo que envió el cliente. */
async function notifyFerro(
  { link, test, previous }: { link: FoundLink; test: InitialTest; previous: TestResults | null },
  db: Db,
): Promise<void> {
  const { customer, program } = link.initialTest;
  try {
    const before = new Map(
      previous ? describeResults(previous).map((row) => [row.label, row.value]) : [],
    );
    await sendInitialTestsEmail({
      correction: previous !== null,
      customerName: customer.fullName,
      customerEmail: customer.email,
      customerWhatsapp: customer.whatsapp,
      programName: program.name,
      submittedOn: formatBusinessDate(test.correctedAt ?? test.submittedAt!),
      results: describeResults(storedResults(test)).map((row) => ({
        ...row,
        previous:
          previous && before.get(row.label) !== row.value ? (before.get(row.label) ?? null) : null,
      })),
      comment: test.comment,
      customerUrl: `${getConfig().APP_URL}${panelCustomerPath(customer.id)}`,
      whatsappUrl: buildWhatsAppLink(customer.whatsapp.replace(/^\+/, "")),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "error desconocido";
    console.error(`[initial-tests] No se pudo avisar a Ferro de las pruebas ${test.id}:`, reason);
    await recordAudit(
      {
        action: "tests.notification_failed",
        actor: "system",
        entityType: "InitialTest",
        entityId: test.id,
        metadata: { reason },
      },
      db,
    ).catch(() => undefined);
  }
}

// ─── Para la ficha ──────────────────────────────────────────────────────────

export type PanelTestResult = {
  id: string;
  programName: string;
  rows: TestRow[];
  comment: string | null;
  submittedAt: Date;
  correctedAt: Date | null;
};

export type PanelInitialTests = {
  /** Pruebas del mes vigente que se le pidieron y todavía no envía (Fase 13). */
  pending: {
    programName: string;
    requestedAt: Date;
    hasProgress: boolean;
    reminderSentAt: Date | null;
  } | null;
  /** El cliente tiene un enlace vigente para llenar o corregir las del mes vigente. */
  open: boolean;
  /** Se le puede mandar el enlace por correo: no ha enviado las del plan que sigue. */
  canEmail: boolean;
  /** Enviadas, de la más reciente a la más antigua. */
  results: PanelTestResult[];
};

type LiveBlocks = ReadonlyArray<Pick<PlanBlock, "recordedAt" | "deliveredOn">>;

/**
 * ¿Se están esperando estas pruebas? Se le pidieron, no las ha enviado, Ferro no las canceló y no
 * recibió ya su plan. No depende de que el enlace siga vigente: para eso está el reenvío.
 */
export function isWaitingForTests(
  test: Pick<InitialTest, "createdAt" | "submittedAt" | "cancelledAt"> | null,
  liveBlocks: LiveBlocks,
): boolean {
  return Boolean(
    test && !test.submittedAt && !test.cancelledAt && !planReceivedAfter(test, liveBlocks),
  );
}

/** `current`: las pruebas del mes vigente (`currentTests`), o `null`. */
export function summarizeInitialTests<
  T extends InitialTest & {
    program: { name: string };
    links: ReadonlyArray<{ expiresAt: Date }>;
  },
>(tests: readonly T[], current: T | null, liveBlocks: LiveBlocks, now: Date): PanelInitialTests {
  const hasLink = current?.links.some((link) => link.expiresAt.getTime() > now.getTime());
  const editable = current && !planReceivedAfter(current, liveBlocks) ? current : null;
  return {
    pending:
      current && isWaitingForTests(current, liveBlocks)
        ? {
            programName: current.program.name,
            requestedAt: current.createdAt,
            hasProgress: Object.keys(storedResults(current)).length > 0,
            reminderSentAt: current.reminderSentAt,
          }
        : null,
    open: Boolean(editable && hasLink),
    canEmail: !editable?.submittedAt,
    results: tests
      .filter((test) => test.submittedAt)
      .sort((a, b) => b.submittedAt!.getTime() - a.submittedAt!.getTime())
      .map((test) => ({
        id: test.id,
        programName: test.program.name,
        rows: describeResults(storedResults(test)),
        comment: test.comment,
        submittedAt: test.submittedAt!,
        correctedAt: test.correctedAt,
      })),
  };
}
