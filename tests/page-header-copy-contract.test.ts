import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/oneit-page-header.tsx", "utf8");

describe("page header copy contract", () => {
  it("preserves the supplied eyebrow instead of rewriting institutional labels", () => {
    expect(source).toContain("const displayEyebrow = eyebrow;");
    expect(source).not.toContain('replace(/organização/gi, "prestador de serviço")');
  });
});
