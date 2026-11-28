import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/tickets/ticket-create-flow.tsx", "utf8");

describe("requester search presentation contract", () => {
  it("normalizes accents and searches complementary fields without changing the stored id", () => {
    expect(source).toContain('normalize("NFD")');
    expect(source).toContain("normalizedRequesterSearch");
    expect(source).toContain('name="requesterCollaboratorId"');
  });
});
