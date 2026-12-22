import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readTestGuide } from "./test-guides";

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
