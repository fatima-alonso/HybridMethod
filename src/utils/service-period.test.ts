import { describe, expect, it } from "vitest";

import {
  addBusinessMonths,
  addOneBusinessMonth,
  firstMonthOf,
  numberCustomerMonths,
  oneMonthServicePeriod,
} from "./service-period";

/** México centro es UTC-6 todo el año desde 2022 (sin horario de verano). */
describe("periodo de un mes (DECISIONS A19, A23)", () => {
  it.each([
    // [confirmación UTC, fin esperado UTC]
    ["2026-11-24T16:30:00.000Z", "2026-12-24T16:30:00.000Z"],
    ["2026-12-15T18:00:00.000Z", "2027-01-15T18:00:00.000Z"],
    // 31 de enero → último día de febrero (2027 no es bisiesto, 2028 sí).
    ["2027-01-31T15:00:00.000Z", "2027-02-28T15:00:00.000Z"],
    ["2028-01-31T15:00:00.000Z", "2028-02-29T15:00:00.000Z"],
    // 31 de marzo → 30 de abril.
    ["2027-03-31T12:00:00.000Z", "2027-04-30T12:00:00.000Z"],
  ])("confirmado el %s termina el %s", (start, end) => {
    expect(addOneBusinessMonth(new Date(start)).toISOString()).toBe(end);
  });

  it("usa el día de la zona del negocio, no el de UTC", () => {
    // 1 de febrero 02:00 UTC = 31 de enero 20:00 en Ciudad de México → 28 de febrero 20:00 local.
    expect(addOneBusinessMonth(new Date("2027-02-01T02:00:00.000Z")).toISOString()).toBe(
      "2027-03-01T02:00:00.000Z",
    );
  });

  it("conserva los milisegundos y empieza en la confirmación", () => {
    const confirmedAt = new Date("2026-11-24T16:30:12.345Z");
    expect(oneMonthServicePeriod(confirmedAt)).toEqual({
      serviceStartDate: confirmedAt,
      serviceEndDate: new Date("2026-12-24T16:30:12.345Z"),
    });
  });
});

describe("número de mes del cliente (DECISIONS A44)", () => {
  const month = (day: string, programId = "run") => {
    const startDate = new Date(`${day}T16:00:00Z`);
    return {
      id: day,
      programId,
      startDate,
      endDate: addOneBusinessMonth(startDate),
      paidAt: startDate,
    };
  };
  const numbers = (...months: ReturnType<typeof month>[]) => {
    const result = numberCustomerMonths(months);
    return months.map(({ id }) => result.get(id));
  };

  it("cuenta seguido por fecha, sin importar el orden en que llegan", () => {
    expect(numbers(month("2026-03-10"), month("2026-01-10"), month("2026-02-10"))).toEqual([
      3, 1, 2,
    ]);
  });

  it("vuelve a 1 al cambiar de programa, también si regresa a uno anterior", () => {
    expect(
      numbers(
        month("2026-01-10"),
        month("2026-02-10"),
        month("2026-03-10", "strength"),
        month("2026-04-10", "strength"),
        month("2026-05-10"),
      ),
    ).toEqual([1, 2, 1, 2, 1]);
  });

  it("una pausa de menos de un mes sigue la cuenta; de un mes o más, la reinicia", () => {
    // El mes del 10 de enero termina el 10 de febrero: el límite es el 10 de marzo.
    expect(numbers(month("2026-01-10"), month("2026-03-09"))).toEqual([1, 2]);
    expect(numbers(month("2026-01-10"), month("2026-03-10"))).toEqual([1, 1]);
  });
});

describe("Mes 1 del que viene un mes pagado (DECISIONS A48)", () => {
  const month = (id: string, day: string, programId = "run") => {
    const startDate = new Date(`${day}T16:00:00Z`);
    return { id, programId, startDate, endDate: addOneBusinessMonth(startDate), paidAt: startDate };
  };

  it("es el primero sin interrupción, y cambia con el programa o tras un mes sin pagar", () => {
    const months = [
      month("a", "2026-01-10"),
      month("b", "2026-02-10"),
      month("c", "2026-03-10", "strength"),
      month("d", "2026-04-10", "strength"),
      month("e", "2026-06-10", "strength"),
    ];
    // En desorden, para comprobar que se ordenan.
    const first = (id: string) => firstMonthOf([...months].reverse(), id).id;
    expect(["a", "b", "c", "d", "e"].map(first)).toEqual(["a", "a", "c", "c", "e"]);
  });

  it("suma y resta meses, ajustando al último día del mes", () => {
    const date = new Date("2027-03-31T18:00:00Z");
    expect(addBusinessMonths(date, -1).toISOString()).toBe("2027-02-28T18:00:00.000Z");
    expect(addBusinessMonths(date, -12).toISOString()).toBe("2026-03-31T18:00:00.000Z");
    expect(addBusinessMonths(date, 9).toISOString()).toBe("2027-12-31T18:00:00.000Z");
  });
});
