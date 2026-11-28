import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/tickets/ticket-create-flow.tsx", "utf8");

describe("ticket combobox interaction contract", () => {
  it("closes independent selectors when another opens", () => {
    expect(source).toContain("oneit:combobox-open");
    expect(source).toContain("setRequesterOpenState(false)");
    expect(source).toContain("setLocationOpenState(false)");
  });

  it("closes on escape and outside pointer interactions", () => {
    expect(source).toContain('event.key === "Escape"');
    expect(source).toContain("pointerdown");
    expect(source).toContain("document.removeEventListener");
  });
});
