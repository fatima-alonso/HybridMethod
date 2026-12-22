import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { generateToken, hashToken } from "@/lib/crypto";
import { createTestPrisma, testDatabaseUrl, truncateAll } from "@/test/db";

import {
  createSession,
  purgeOldSessions,
  revokeAllSessions,
  revokeSession,
  validateSession,
} from "./session.service";

const DAY = 24 * 3600_000;
const SUBJECT = "panel:ferro";

describe.skipIf(!testDatabaseUrl)("sesiones genéricas (Fase 9, DECISIONS A43)", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  const now = new Date("2026-12-18T16:00:00Z");

  beforeEach(() => truncateAll(prisma));
  afterAll(() => prisma.$disconnect());

  it("guarda solo el hash del token y la sesión vale hasta que vence", async () => {
    const { token, session } = await createSession(
      { subject: SUBJECT, ttlMs: 14 * DAY },
      { ip: "203.0.113.1", userAgent: "vitest" },
      prisma,
      now,
    );
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = await prisma.authSession.findUniqueOrThrow({ where: { id: session.id } });
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored.expiresAt).toEqual(new Date(now.getTime() + 14 * DAY));

    expect(
      await validateSession(SUBJECT, token, prisma, new Date(now.getTime() + 13 * DAY)),
    ).not.toBeNull();
    expect(
      await validateSession(SUBJECT, token, prisma, new Date(now.getTime() + 14 * DAY)),
    ).toBeNull();
  });

  it("rechaza un token alterado, de otro formato, de otro sujeto o vacío", async () => {
    const { token } = await createSession({ subject: SUBJECT, ttlMs: DAY }, {}, prisma, now);
    const altered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
    expect(await validateSession(SUBJECT, altered, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, `${token}x`, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, "", prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, undefined, prisma, now)).toBeNull();
    expect(await validateSession("customer:x", token, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, generateToken(), prisma, now)).toBeNull();
  });

  it("cerrar una sesión la invalida al momento; cerrar todas deja fuera a todos los dispositivos", async () => {
    const a = await createSession({ subject: SUBJECT, ttlMs: DAY }, {}, prisma, now);
    const b = await createSession({ subject: SUBJECT, ttlMs: DAY }, {}, prisma, now);
    const c = await createSession({ subject: SUBJECT, ttlMs: DAY }, {}, prisma, now);
    const other = await createSession({ subject: "otro", ttlMs: DAY }, {}, prisma, now);

    expect(await revokeSession(SUBJECT, a.token, prisma, now)).not.toBeNull();
    expect(await revokeSession(SUBJECT, a.token, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, a.token, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, b.token, prisma, now)).not.toBeNull();

    expect(await revokeAllSessions(SUBJECT, prisma, now)).toBe(2);
    expect(await validateSession(SUBJECT, b.token, prisma, now)).toBeNull();
    expect(await validateSession(SUBJECT, c.token, prisma, now)).toBeNull();
    expect(await validateSession("otro", other.token, prisma, now)).not.toBeNull();
  });

  it("la purga borra solo las vencidas o cerradas hace más de 30 días", async () => {
    await createSession(
      { subject: SUBJECT, ttlMs: DAY },
      {},
      prisma,
      new Date(now.getTime() - 40 * DAY),
    );
    const recent = await createSession({ subject: SUBJECT, ttlMs: DAY }, {}, prisma, now);
    expect(await purgeOldSessions(prisma, now)).toBe(1);
    expect(await prisma.authSession.count()).toBe(1);
    expect(await validateSession(SUBJECT, recent.token, prisma, now)).not.toBeNull();
  });
});
