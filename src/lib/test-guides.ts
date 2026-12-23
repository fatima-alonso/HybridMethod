import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { ProgramSlug } from "@/content/programs";

/**
 * Guías en PDF de las pruebas iniciales (Fase 13, DECISIONS A48). Los archivos de Ferro van en
 * `assets/guias/<slug>.pdf`; `next.config.ts` los incluye en las funciones que mandan correos. Si
 * falta uno, el correo sale sin adjunto y sin mencionarlo.
 */
export type TestGuide = { filename: string; content: Uint8Array };

const GUIDE_FILE_NAMES: Record<ProgramSlug, string> = {
  "hm-run": "Guia de pruebas HM RUN.pdf",
  "hm-strength": "Guia de pruebas HM STRENGTH.pdf",
  "hm-complete": "Guia de pruebas HM COMPLETE.pdf",
};

export async function readTestGuide(program: ProgramSlug): Promise<TestGuide | null> {
  try {
    const content = await readFile(join(process.cwd(), "assets", "guias", `${program}.pdf`));
    return { filename: GUIDE_FILE_NAMES[program], content };
  } catch {
    console.warn(`[guias] Falta assets/guias/${program}.pdf: el correo sale sin la guía.`);
    return null;
  }
}
