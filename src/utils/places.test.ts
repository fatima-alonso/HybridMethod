import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import { isPlaceHeld, kindForPayment, placeHeldThrough } from "./places";

const money = (value: number) => new Prisma.Decimal(value);

describe("reglas del cupo (Fase 17, DECISIONS A53)", () => {
  it("guarda el lugar hasta el final del día 7 en Ciudad de México", () => {
    const end = new Date("2027-01-29T05:00:00Z"); // 28 de enero, 23:00
    expect(placeHeldThrough(end)).toBe("2027-02-04");
    expect(isPlaceHeld(end, new Date("2027-02-05T05:59:59Z"))).toBe(true);
    expect(isPlaceHeld(end, new Date("2027-02-05T06:00:00Z"))).toBe(false);
  });

  it("solo una cortesía ($0 por un cupón) ocupa un lugar de amigos, sin importar el código", () => {
    expect(kindForPayment({ amount: money(0), discountAmount: money(1080) })).toBe("friend");
    expect(kindForPayment({ amount: money(540), discountAmount: money(540) })).toBe("client");
    expect(kindForPayment({ amount: money(1080), discountAmount: null })).toBe("client");
    expect(kindForPayment(null)).toBe("client");
  });
});
