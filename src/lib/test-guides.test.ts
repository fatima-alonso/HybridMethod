import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PROGRAM_TESTS } from "@/content/initial-tests";
import type { ProgramSlug } from "@/content/programs";

import { readTestGuide } from "./test-guides";

const repoRoot = process.cwd();
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "guias-"));
  await mkdir(join(root, "assets", "guias"), { recursive: true });
  vi.spyOn(process, "cwd").mockReturnValue(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

it("lee la guía del programa; si falta, devuelve null y avisa en el log", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await writeFile(join(root, "assets", "guias", "hm-run.pdf"), "%PDF-1.7");
  const guide = await readTestGuide("hm-run");
  expect(guide!.filename).toBe("Guia de pruebas HM RUN.pdf");
  expect(Buffer.from(guide!.content).toString()).toBe("%PDF-1.7");
  expect(await readTestGuide("hm-strength")).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
});

it("el repositorio trae la guía de cada programa", async () => {
  vi.spyOn(process, "cwd").mockReturnValue(repoRoot);
  for (const slug of Object.keys(PROGRAM_TESTS) as ProgramSlug[]) {
    const guide = await readTestGuide(slug);
    expect(Buffer.from(guide!.content.subarray(0, 5)).toString()).toBe("%PDF-");
  }
});
