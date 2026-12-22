import type { TestRow } from "@/utils/initial-tests";

/** Resultados de unas pruebas iniciales. La usan la página del cliente y el panel. */
export function ResultsTable({ rows }: { rows: readonly TestRow[] }) {
  return (
    <dl className="divide-y divide-bone/10 border-y border-bone/10">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="text-sm text-bone/75 sm:text-base">{label}</dt>
          <dd className="shrink-0 text-right font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
