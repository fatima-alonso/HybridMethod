import {
  PROGRAM_TESTS,
  PACE_LABEL,
  RUN_MARK_MAX_AGE_DAYS,
  TEST_FIELD_ERRORS,
  TEST_FIELD_KEYS,
  TEST_FIELDS,
  type TestFieldKey,
} from "@/content/initial-tests";
import { formatDateString } from "@/content/plan-delivery";
import type { ProgramSlug } from "@/content/programs";
import { addDays, isValidDateString, type DateString } from "@/utils/business-calendar";

/**
 * Lectura, validación y formato de las pruebas iniciales (Fase 12, DECISIONS A47). Lógica pura: la
 * usan el formulario en el navegador y el servidor, que vuelve a validar todo.
 */

/** Resultados guardados: tiempos en segundos, cargas en libras y fechas AAAA-MM-DD. */
export type TestResults = Partial<Record<TestFieldKey, number | string>>;
/** Lo que se escribe en el formulario, por campo. */
export type TestInput = Partial<Record<TestFieldKey, string>>;
export type TestErrors = Partial<Record<TestFieldKey, string>>;
export type RunDateRange = { minDate: DateString; maxDate: DateString };

const POUNDS_PER_KILO = 2.2046226218;

/** Segundos → "25:30". */
export function formatTestTime(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "25:30" → 1530, o `null` si no tiene ese formato. */
export function parseTestTime(value: string): number | null {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Número positivo con un decimal como máximo; acepta coma o punto. */
export function parseLoad(value: string): number | null {
  const text = value.trim().replace(",", ".");
  return /^\d{1,4}(\.\d)?$/.test(text) ? Number(text) : null;
}

/** Kilos → libras, redondeado a un decimal. */
export function kilosToPounds(kilos: number): number {
  return Math.round(kilos * POUNDS_PER_KILO * 10) / 10;
}

/** Ritmo medio de 5 km: "5:06 min/km". */
export function run5kPace(seconds: number): string {
  return `${formatTestTime(Math.round(seconds / 5))} min/km`;
}

/**
 * Fechas aceptadas para la marca de 5 km: hasta hoy y con dos semanas como máximo, contadas desde
 * hoy o, al corregir, desde el día en que se enviaron (si no, corregir otro dato obligaría a repetir
 * la prueba).
 */
export function runDateRange(today: DateString, submittedOn: DateString | null): RunDateRange {
  return { minDate: addDays(submittedOn ?? today, -RUN_MARK_MAX_AGE_DAYS), maxDate: today };
}

function parseField(
  key: TestFieldKey,
  text: string,
  range: RunDateRange,
): { value: number | string } | { error: string } {
  const field = TEST_FIELDS[key];
  switch (field.kind) {
    case "time": {
      const seconds = parseTestTime(text);
      if (seconds === null) return { error: TEST_FIELD_ERRORS.time(field.example) };
      return seconds < field.minSeconds || seconds > field.maxSeconds
        ? {
            error: TEST_FIELD_ERRORS.timeRange(
              formatTestTime(field.minSeconds),
              formatTestTime(field.maxSeconds),
            ),
          }
        : { value: seconds };
    }
    case "load": {
      const pounds = parseLoad(text);
      if (pounds === null) return { error: TEST_FIELD_ERRORS.load };
      return pounds < field.minPounds || pounds > field.maxPounds
        ? { error: TEST_FIELD_ERRORS.loadRange(field.minPounds, field.maxPounds) }
        : { value: pounds };
    }
    case "date":
      if (!isValidDateString(text)) return { error: TEST_FIELD_ERRORS.date };
      if (text > range.maxDate) return { error: TEST_FIELD_ERRORS.dateFuture };
      return text < range.minDate
        ? { error: TEST_FIELD_ERRORS.dateTooOld(formatDateString(range.minDate)) }
        : { value: text };
  }
}

/**
 * Valida lo que se escribió para un programa. Con `complete` todos los campos son obligatorios
 * (enviar); sin él se aceptan vacíos (guardar avance), pero lo escrito debe ser válido. Los campos
 * de otros programas se ignoran.
 */
export function parseTestInput(
  program: ProgramSlug,
  input: TestInput,
  { complete, range }: { complete: boolean; range: RunDateRange },
): { results: TestResults; errors: TestErrors | null } {
  const results: TestResults = {};
  const errors: TestErrors = {};
  for (const key of PROGRAM_TESTS[program]) {
    const text = (input[key] ?? "").trim();
    if (!text) {
      if (complete) errors[key] = TEST_FIELD_ERRORS.required;
      continue;
    }
    const parsed = parseField(key, text, range);
    if ("error" in parsed) errors[key] = parsed.error;
    else results[key] = parsed.value;
  }
  return { results, errors: Object.keys(errors).length > 0 ? errors : null };
}

/** Resultados guardados → texto de cada campo del formulario. */
export function toTestInput(results: TestResults): TestInput {
  const input: TestInput = {};
  for (const key of TEST_FIELD_KEYS) {
    const value = results[key];
    if (value === undefined) continue;
    input[key] = TEST_FIELDS[key].kind === "time" ? formatTestTime(Number(value)) : String(value);
  }
  return input;
}

export type TestRow = { label: string; value: string };

/** Resultados listos para mostrar, en orden, con el ritmo calculado de los 5 km. */
export function describeResults(results: TestResults): TestRow[] {
  const rows: TestRow[] = [];
  for (const key of TEST_FIELD_KEYS) {
    const value = results[key];
    if (value === undefined) continue;
    const { kind, label } = TEST_FIELDS[key];
    if (kind === "date") rows.push({ label, value: formatDateString(String(value)) });
    else if (kind === "load") rows.push({ label, value: `${value} lb` });
    else rows.push({ label, value: `${formatTestTime(Number(value))} min` });
    if (key === "run5kTime") rows.push({ label: PACE_LABEL, value: run5kPace(Number(value)) });
  }
  return rows;
}
