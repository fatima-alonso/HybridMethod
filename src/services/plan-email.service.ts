import type { PlanBlock, PlanEmail, Prisma } from "@/generated/prisma/client";
import { formatDateString } from "@/content/plan-delivery";
import { getConfig, getWhatsAppNumber } from "@/lib/config";
import { getPrisma } from "@/lib/prisma";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { buildWhatsAppLink } from "@/utils/whatsapp";

import { recordAudit } from "./audit.service";
import {
  recordDeliveryFromPanel,
  summarizePlanBlock,
  withLatestBlock,
  type DeliveryInput,
  type PlanBlockSummary,
} from "./delivery.service";
import { sendPlanDeliveryEmail } from "./email.service";
import { PlanBlockWithoutDurationError } from "./errors";
import { assertPanelPin } from "./panel-pin.service";
import type { RequestContext } from "./transfer.service";

/**
 * Envío del plan en PDF desde la ficha del cliente (Fase 11, RF-26, DECISIONS B20 b y e, A45, SDD
 * §7.9). Pide el PIN de Ferro aunque haya sesión.
 *
 * 1. Se comprueba el PIN. Si es incorrecto no se registra ni se envía nada; tras 5 seguidos, los
 *    envíos se bloquean 15 minutos. El resto del panel, incluido registrar sin enviar, sigue igual.
 * 2. En una transacción se registra la entrega (si es nueva) y el intento de envío (PlanEmail).
 * 3. Después se envía el correo. Si falla, la entrega queda registrada y el intento, como fallido.
 *
 * El PDF y el mensaje no se guardan: solo el nombre del archivo y la fecha.
 */

/** El PDF ya validado, con el nombre que verá el cliente. */
export type PlanFile = { name: string; content: Uint8Array };

type PlanEmailContent = { message: string | null; file: PlanFile };

export type SendPlanResult = {
  block: PlanBlockSummary;
  /** `false` si el correo no salió: la entrega sigue registrada y se puede intentar de nuevo. */
  emailed: boolean;
};

/** "Registrar entrega" con la casilla de enviar el plan por correo. */
export async function recordAndSendPlan(
  input: DeliveryInput &
    PlanEmailContent & { customerId: string; latestBlockId: string | null; pin: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<SendPlanResult> {
  await assertPin(input.pin, context, db, now, pinHash);
  let recorded: { block: PlanBlock; email: PlanEmail } | undefined;
  await recordDeliveryFromPanel(input, context, db, now, async (block, tx) => {
    recorded = { block, email: await createAttempt(block, input.file, tx, now) };
  });
  return deliver(recorded!.block, recorded!.email, input, context, db);
}

/** "Enviar plan", "Reenviar plan" o "Intentar de nuevo" en el bloque más reciente. */
export async function resendPlan(
  input: PlanEmailContent & { blockId: string; pin: string },
  context: RequestContext = {},
  db = getPrisma(),
  now: Date = new Date(),
  pinHash: string | undefined = getConfig().FERRO_APPROVAL_PIN_HASH,
): Promise<SendPlanResult> {
  await assertPin(input.pin, context, db, now, pinHash);
  const { block, email } = await withLatestBlock(input.blockId, db, async (tx, current) => {
    if (!current.weeks) throw new PlanBlockWithoutDurationError();
    return { block: current, email: await createAttempt(current, input.file, tx, now) };
  });
  return deliver(block, email, input, context, db);
}

function assertPin(
  pin: string,
  context: RequestContext,
  db: ReturnType<typeof getPrisma>,
  now: Date,
  pinHash: string | undefined,
): Promise<void> {
  return assertPanelPin(
    {
      pin,
      pinHash,
      rule: RATE_LIMITS.panelPlanEmailPin,
      audit: { action: "plan.pin_failed", entityType: "Panel", entityId: "plan-email" },
    },
    context,
    db,
    now,
  );
}

function createAttempt(
  block: PlanBlock,
  file: PlanFile,
  tx: Prisma.TransactionClient,
  now: Date,
): Promise<PlanEmail> {
  return tx.planEmail.create({
    data: { planBlockId: block.id, fileName: file.name, createdAt: now },
  });
}

/** Envía el correo y anota el resultado. Nunca lanza por un fallo del correo. */
async function deliver(
  block: PlanBlock,
  email: PlanEmail,
  { message, file }: PlanEmailContent,
  context: RequestContext,
  db: ReturnType<typeof getPrisma>,
): Promise<SendPlanResult> {
  const summary = summarizePlanBlock(block);
  let emailed = false;
  try {
    const [customer, program] = await Promise.all([
      db.customer.findUniqueOrThrow({ where: { id: block.customerId } }),
      db.program.findUniqueOrThrow({ where: { id: block.programId } }),
    ]);
    const whatsappNumber = getWhatsAppNumber();
    await sendPlanDeliveryEmail({
      to: customer.email,
      customerName: customer.fullName,
      programName: program.name,
      startsOn: formatDateString(summary.startsOn),
      endsOn: formatDateString(summary.endsOn!),
      weeks: summary.weeks!,
      message,
      fileName: file.name,
      pdf: file.content,
      whatsappUrl: whatsappNumber
        ? buildWhatsAppLink(
            whatsappNumber,
            `Hola Ferro, soy ${customer.fullName}. Recibí mi plan de ${program.name}.`,
          )
        : null,
    });
    emailed = true;
  } catch (error) {
    console.error(
      `[plan-email] No se pudo enviar el plan del bloque ${block.id}:`,
      error instanceof Error ? error.name : "error desconocido",
    );
  }

  try {
    await db.$transaction(async (tx) => {
      const at = new Date();
      await tx.planEmail.update({
        where: { id: email.id },
        data: emailed ? { sentAt: at } : { failedAt: at },
      });
      await recordAudit(
        {
          action: emailed ? "plan.emailed" : "plan.email_failed",
          actor: "ferro",
          entityType: "PlanBlock",
          entityId: block.id,
          ip: context.ip,
          userAgent: context.userAgent,
          metadata: { emailId: email.id, fileName: file.name, sizeBytes: file.content.length },
        },
        tx,
      );
    });
  } catch (error) {
    // El correo ya salió (o ya falló): la ficha dirá que no se pudo confirmar el envío.
    console.error(
      `[plan-email] No se pudo anotar el resultado del envío ${email.id}:`,
      error instanceof Error ? error.name : "error desconocido",
    );
  }
  return { block: summary, emailed };
}

// ─── Para la ficha ──────────────────────────────────────────────────────────

export type PlanEmailStatus = {
  /** Último envío que sí salió. */
  sent: { at: Date; fileName: string } | null;
  /**
   * El intento más reciente no salió (`failed`) o no se supo si salió (`unconfirmed`: el servidor
   * se detuvo a medio envío). `null` si salió o si nunca se intentó.
   */
  problem: "failed" | "unconfirmed" | null;
};

/** Resume los envíos de un bloque, del más reciente al más antiguo. */
export function planEmailStatus(
  emails: ReadonlyArray<Pick<PlanEmail, "fileName" | "sentAt" | "failedAt">>,
): PlanEmailStatus {
  const [latest] = emails;
  const sent = emails.find((email) => email.sentAt);
  return {
    sent: sent ? { at: sent.sentAt!, fileName: sent.fileName } : null,
    problem: !latest || latest.sentAt ? null : latest.failedAt ? "failed" : "unconfirmed",
  };
}
