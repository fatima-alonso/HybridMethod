/**
 * El PDF de un plan (Fase 11, DECISIONS A45). Lógica pura: la usan el formulario del panel (tamaño)
 * y el servidor, que es quien decide si el archivo se acepta.
 */

/** 4 MB: con el resto del formulario cabe en el límite de 4.5 MB por solicitud de Vercel. */
export const MAX_PLAN_FILE_BYTES = 4 * 1024 * 1024;
export const PLAN_MESSAGE_MAX_LENGTH = 1000;

const MAX_BASE_NAME_LENGTH = 100;

/**
 * ¿Es un PDF por su contenido? Empieza con `%PDF-` y cierra con `%%EOF` (un archivo cortado no lo
 * tiene). El nombre y el tipo que declara el navegador no cuentan.
 */
export function isPdf(bytes: Uint8Array): boolean {
  const ascii = (part: Uint8Array) => String.fromCharCode(...part);
  return ascii(bytes.subarray(0, 5)) === "%PDF-" && ascii(bytes.subarray(-1024)).includes("%%EOF");
}

/**
 * Nombre con el que el cliente recibe el PDF: sin ruta ni caracteres de control o invisibles, de
 * largo razonable y siempre con `.pdf`.
 */
export function planFileName(name: string): string {
  const base = (name.split(/[/\\]/).at(-1) ?? "")
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\.pdf$/i, "")
    .trim();
  return `${[...base].slice(0, MAX_BASE_NAME_LENGTH).join("").trim() || "plan"}.pdf`;
}
