import { generateToken, hashToken } from "@/lib/crypto";
import type { Db } from "@/lib/prisma";

/**
 * Enlace de confirmación de los correos anteriores a la Fase 14 (`/transfer/confirm/[token]`). La app
 * ya no los crea (DECISIONS A49), pero los que se enviaron funcionan hasta que vencen.
 */
export async function createTransferLink(contractId: string, db: Db, now: Date): Promise<string> {
  const token = generateToken();
  await db.transferApproval.create({
    data: {
      contractId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + 7 * 24 * 3600_000),
      createdAt: now,
    },
  });
  return token;
}
