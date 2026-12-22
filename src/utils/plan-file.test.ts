import { describe, expect, it } from "vitest";

import { isPdf, planFileName } from "./plan-file";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("PDF del plan (DECISIONS A45)", () => {
  it("reconoce un PDF por su contenido", () => {
    expect(isPdf(bytes("%PDF-1.7\n…contenido…\n%%EOF\n"))).toBe(true);
    for (const other of [
      "",
      "%PDF-1.7 cortado a la mitad",
      "<html>%PDF-1.7 %%EOF</html>",
      "PK\u0003\u0004 un .docx %%EOF",
    ]) {
      expect(isPdf(bytes(other))).toBe(false);
    }
  });

  it("limpia el nombre del archivo y siempre termina en .pdf", () => {
    expect(planFileName("Plan Ana · diciembre.PDF")).toBe("Plan Ana · diciembre.pdf");
    expect(planFileName("C:\\planes\\ana.pdf")).toBe("ana.pdf");
    expect(planFileName("../../etc/ana")).toBe("ana.pdf");
    expect(planFileName("ana\r\nBcc: x\u202Efdp.pdf")).toBe("anaBcc: xfdp.pdf");
    expect(planFileName(".pdf")).toBe("plan.pdf");
    expect(planFileName(`${"a".repeat(300)}.pdf`)).toHaveLength(104);
  });
});
