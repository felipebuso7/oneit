import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("RTO navigation", () => {
  it("keeps the RTO route and removes the duplicate reports menu link", () => {
    const layout = readFileSync("src/app/(portal)/layout.tsx", "utf8");
    const navigation = existsSync("src/lib/navigation/portal-navigation.ts")
      ? readFileSync("src/lib/navigation/portal-navigation.ts", "utf8")
      : layout;
    expect(navigation).toContain('["RTOs Encerradas", "/portal/field-service-reports"]');
    expect(navigation).not.toMatch(/\["Relatórios",\s*"\/portal\/reports"\]/);
    expect(existsSync("src/app/(portal)/portal/reports/page.tsx")).toBe(true);
  });
});
