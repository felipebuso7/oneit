import { describe, expect, it } from "vitest";
import { normalizeNavigationHref } from "@/lib/navigation/normalize-href";

describe("normalizeNavigationHref", () => {
  it("removes an accidentally duplicated absolute URL", () => {
    expect(normalizeNavigationHref("/portal/field-servicehttps://www.oneit.tec.br/portal/field-service")).toBe("/portal/field-service");
  });

  it("keeps internal navigation paths unchanged", () => {
    expect(normalizeNavigationHref("/portal/field-service")).toBe("/portal/field-service");
  });
});
