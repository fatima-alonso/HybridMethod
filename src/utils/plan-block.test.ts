import { describe, expect, it } from "vitest";

import { needsPlan, planBlockDates, planNoticeDate, planStatus, planUrgency } from "./plan-block";

describe("días de un bloque de plan (DECISIONS A44)", () => {
  it("empieza el día de la entrega y termina n semanas después, inclusive", () => {
    // Lunes 7 de diciembre, 4 semanas: hasta el domingo 3 de enero.
    expect(planBlockDates("2026-12-07", 4, null)).toMatchObject({
      startsOn: "2026-12-07",
      endsOn: "2027-01-03",
    });
    expect(planBlockDates("2026-12-07", 1, null).endsOn).toBe("2026-12-13");
    expect(planBlockDates("2026-12-07", 12, null).endsOn).toBe("2027-02-28");
  });

  it("si se adelanta, empieza al día siguiente de que termine el anterior", () => {
    expect(planBlockDates("2026-12-07", 1, "2026-12-10").startsOn).toBe("2026-12-11");
    // El último día del bloque anterior todavía cuenta como vigente.
    expect(planBlockDates("2026-12-07", 1, "2026-12-07").startsOn).toBe("2026-12-08");
    expect(planBlockDates("2026-12-07", 1, "2026-12-06").startsOn).toBe("2026-12-07");
  });

  it("avisa cuando faltan 3 días hábiles, sin contar fines de semana ni festivos", () => {
    // Termina domingo 13: viernes, jueves y miércoles → martes 8.
    expect(planNoticeDate("2026-12-13", 3)).toBe("2026-12-08");
    // Termina domingo 27 y el viernes 25 es festivo: jueves, miércoles y martes → lunes 21.
    expect(planNoticeDate("2026-12-27", 3)).toBe("2026-12-21");
  });

  it("respeta otra anticipación (PLAN_NOTICE_BUSINESS_DAYS, A49)", () => {
    expect(planNoticeDate("2026-12-13", 1)).toBe("2026-12-10");
    expect(planNoticeDate("2026-12-13", 5)).toBe("2026-12-04");
    const block = { deliveredOn: "2026-12-07", endsOn: "2026-12-13" } as const;
    expect(planStatus(block, "2026-12-01", "2026-12-08", 1).kind).toBe("covered");
    const ending = planStatus(block, "2026-12-01", "2026-12-04", 5);
    expect(ending.kind).toBe("ending");
    // Con más días de anticipación, sigue antes que los que solo necesitan la duración.
    expect(planUrgency(ending)).toBeGreaterThan(
      planUrgency({ kind: "no_duration", deliveredOn: "2026-12-07" }),
    );
  });
});

describe("cómo va el plan de un cliente", () => {
  const latest = (endsOn: "2026-12-13" | null) => ({ deliveredOn: "2026-12-07", endsOn }) as const;

  it("cambia de cubierto a por terminar justo el día del aviso, y luego a terminado", () => {
    expect(planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-07", 3)).toEqual({
      kind: "covered",
      endsOn: "2026-12-13",
    });
    expect(planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-08", 3)).toEqual({
      kind: "ending",
      endsOn: "2026-12-13",
      daysLeft: 3,
    });
    expect(planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-13", 3).kind).toBe("ending");
    expect(planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-15", 3)).toEqual({
      kind: "ended",
      endsOn: "2026-12-13",
      daysWaiting: 2,
    });
  });

  it("quien regresa espera desde que volvió a pagar", () => {
    expect(planStatus(latest("2026-12-13"), "2027-03-01", "2027-03-02", 3)).toMatchObject({
      kind: "ended",
      daysWaiting: 1,
    });
  });

  it("ordena: sin plan, por terminar y al final los que solo necesitan la duración", () => {
    const waiting = planStatus(null, "2026-12-07", "2026-12-07", 3);
    const ending = planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-13", 3);
    const endingLater = planStatus(latest("2026-12-13"), "2026-12-01", "2026-12-08", 3);
    const noDuration = planStatus(latest(null), "2026-12-01", "2026-12-08", 3);
    const order = [waiting, ending, endingLater, noDuration];
    expect(order.every(needsPlan)).toBe(true);
    expect([...order].reverse().sort((a, b) => planUrgency(b) - planUrgency(a))).toEqual(order);
  });
});
