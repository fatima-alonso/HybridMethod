import { generateToken, hashToken } from "@/lib/crypto";
import type { Db } from "@/lib/prisma";

/**
 * Botón de los correos anteriores a DECISIONS A46 (`/plan/entrega/[token]`). La app ya no los
 * crea, pero los que se enviaron siguen funcionando hasta que vencen.
 */
export async function createPlanDeliveryLink(
  servicePeriodId: string,
  db: Db,
  now: Date,
): Promise<string> {
  const token = generateToken();
  await db.planDeliveryLink.create({
    data: {
      servicePeriodId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + 7 * 24 * 3600_000),
      createdAt: now,
    },
  });
  return token;
}
