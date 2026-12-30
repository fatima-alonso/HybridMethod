import { describe, expect, it } from "vitest";

import { addDays, type DateString } from "./business-calendar";
import { renewalReminderDates, renewalReminderFor } from "./renewal-reminder";

const ENDS_ON: DateString = "2027-01-28";

describe("calendario de los recordatorios de renovación (Fase 16, DECISIONS A51)", () => {
  it("tocan 3 días antes, y 3 y 7 días después (ejemplo de la maqueta)", () => {
    expect(renewalReminderDates(ENDS_ON).map(({ kind, dueOn }) => [kind, dueOn])).toEqual([
      ["before_end", "2027-01-25"],
      ["after_3_days", "2027-01-31"],
      ["after_7_days", "2027-02-04"],
    ]);
  });

  it("cada uno puede salir hasta 2 días tarde y nunca coinciden dos", () => {
    const byDay = Object.fromEntries(
      Array.from({ length: 16 }, (_, index) => index - 5).map((offset) => [
        offset,
        renewalReminderFor(ENDS_ON, addDays(ENDS_ON, offset)),
      ]),
    );
    expect(byDay).toEqual({
      [-5]: null,
      [-4]: null,
      [-3]: "before_end",
      [-2]: "before_end",
      [-1]: "before_end",
      0: null,
      1: null,
      2: null,
      3: "after_3_days",
      4: "after_3_days",
      5: "after_3_days",
      6: null,
      7: "after_7_days",
      8: "after_7_days",
      9: "after_7_days",
      10: null,
    });
  });
});
