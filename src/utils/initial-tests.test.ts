import { describe, expect, it } from "vitest";

import { PROGRAM_TESTS, TEST_FIELD_ERRORS } from "@/content/initial-tests";

import {
  describeResults,
  formatTestTime,
  kilosToPounds,
  parseLoad,
  parseTestInput,
  parseTestTime,
  run5kPace,
  runDateRange,
  toTestInput,
} from "./initial-tests";

/** Pruebas iniciales (Fase 12, DECISIONS A47): formatos, límites y campos por programa. */
const range = runDateRange("2026-12-22", null);
const complete = { complete: true, range };
const draft = { complete: false, range };
const loads = {
  squat5Load: "225",
  bench5Load: "155,5",
  hexDeadlift5Load: "315",
  overhead5Load: "95.5",
};

describe("formatos", () => {
  it.each([
    ["25:30", 1530],
    [" 3:05 ", 185],
    ["65:00", 3900],
    ["25:60", null],
    ["25:3", null],
    ["25", null],
    ["1:05:30", null],
    ["-3:00", null],
    ["", null],
  ])("tiempo %j → %j", (text, seconds) => {
    expect(parseTestTime(text)).toBe(seconds);
    if (seconds) expect(formatTestTime(seconds)).toBe(text.trim());
  });

  it.each([
    ["225", 225],
    ["95.5", 95.5],
    ["95,5", 95.5],
    ["95.55", null],
    ["1,000", null],
    ["100 kg", null],
    ["-5", null],
    ["1e3", null],
  ])("carga %j → %j", (text, pounds) => {
    expect(parseLoad(text)).toBe(pounds);
  });

  it("calcula el ritmo de 5 km y convierte kilos a libras con un decimal", () => {
    expect(run5kPace(1530)).toBe("5:06 min/km");
    // 299.6 s/km se redondea a 5:00, nunca a "4:60".
    expect(run5kPace(1498)).toBe("5:00 min/km");
    expect(kilosToPounds(100)).toBe(220.5);
    expect(kilosToPounds(20)).toBe(44.1);
  });
});

describe("parseTestInput", () => {
  it("cada programa pide lo suyo y todo es obligatorio al enviar", () => {
    for (const [program, count] of [
      ["hm-run", 2],
      ["hm-strength", 4],
      ["hm-complete", 8],
    ] as const) {
      const { errors } = parseTestInput(program, {}, complete);
      expect(Object.keys(errors!)).toEqual(PROGRAM_TESTS[program]);
      expect(Object.keys(errors!)).toHaveLength(count);
      expect(new Set(Object.values(errors!))).toEqual(new Set([TEST_FIELD_ERRORS.required]));
      expect(parseTestInput(program, {}, draft)).toEqual({ results: {}, errors: null });
    }
  });

  it("guarda segundos, libras y fecha, e ignora los campos de otro programa", () => {
    const input = { run5kTime: "25:30", run5kDate: "2026-12-20", ...loads };
    expect(parseTestInput("hm-run", input, complete)).toEqual({
      results: { run5kTime: 1530, run5kDate: "2026-12-20" },
      errors: null,
    });
    const { results } = parseTestInput("hm-strength", input, complete);
    expect(results).toEqual({
      squat5Load: 225,
      bench5Load: 155.5,
      hexDeadlift5Load: 315,
      overhead5Load: 95.5,
    });
    expect(toTestInput(results)).toEqual({ ...loads, bench5Load: "155.5" });
  });

  it("al guardar avance, lo que sí se escribió debe ser válido", () => {
    expect(parseTestInput("hm-run", { run5kTime: "25" }, draft).errors).toEqual({
      run5kTime: TEST_FIELD_ERRORS.time("25:30"),
    });
  });

  it("rechaza valores fuera de rango", () => {
    expect(
      parseTestInput("hm-complete", { run5kTime: "2:30", squat5Load: "2" }, draft).errors,
    ).toEqual({
      run5kTime: TEST_FIELD_ERRORS.timeRange("10:00", "90:00"),
      squat5Load: TEST_FIELD_ERRORS.loadRange(5, 1500),
    });
  });

  it("la marca de 5 km tiene como máximo dos semanas", () => {
    const dateError = (run5kDate: string, dates = range) =>
      parseTestInput("hm-run", { run5kDate }, { complete: false, range: dates }).errors?.run5kDate;
    expect(dateError("2026-12-22")).toBeUndefined();
    expect(dateError("2026-12-08")).toBeUndefined();
    expect(dateError("2026-12-07")).toContain("dos semanas");
    expect(dateError("2026-12-23")).toBe(TEST_FIELD_ERRORS.dateFuture);
    expect(dateError("2026-02-30")).toBe(TEST_FIELD_ERRORS.date);
    // Al corregir, las dos semanas se cuentan desde el envío.
    expect(dateError("2026-11-26", runDateRange("2026-12-22", "2026-12-10"))).toBeUndefined();
  });
});

it("describeResults ordena los resultados y agrega el ritmo", () => {
  expect(describeResults({ squat5Load: 225.5, run5kDate: "2026-12-20", run5kTime: 1530 })).toEqual([
    { label: "Tiempo en 5 km", value: "25:30 min" },
    { label: "Ritmo medio en 5 km", value: "5:06 min/km" },
    { label: "Fecha de la marca de 5 km", value: "20 de diciembre de 2026" },
    { label: "Sentadilla, 5 repeticiones", value: "225.5 lb" },
  ]);
});
