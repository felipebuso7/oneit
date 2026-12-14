import { describe, expect, it } from "vitest";
import { activeNavigationHref } from "@/lib/navigation/active-link";
import { readFileSync } from "node:fs";
import { canViewCollaborators } from "@/lib/auth/roles";
import { navIconName } from "@/components/oneit-nav-icon";

const hrefs = ["/portal", "/portal/tickets", "/portal/field-service", "/portal/field-service/finance", "/portal/settings", "/portal/settings/field-service/lpu", "/portal/collaborators"];

describe("portal navigation selection", () => {
  it.each([
    ["/portal", "/portal"],
    ["/portal/tickets/abc", "/portal/tickets"],
    ["/portal/field-service", "/portal/field-service"],
    ["/portal/field-service/finance", "/portal/field-service/finance"],
    ["/portal/field-service/finance/history", "/portal/field-service/finance"],
    ["/portal/settings/field-service/lpu", "/portal/settings/field-service/lpu"],
    ["/portal/collaborators", "/portal/collaborators"],
    ["/portal/collaborators/profile/123", "/portal/collaborators"],
    ["/portal/field-service-reports", undefined],
    ["/portal/unknown", undefined],
  ])("selects only the most specific item for %s", (path, expected) => {
    expect(activeNavigationHref(path!, hrefs)).toBe(expected);
    expect(activeNavigationHref(path!, [...hrefs].reverse())).toBe(expected);
  });

  it("keeps manager scheduling and gives a pure technician only the field portal navigation", () => {
    const layout = readFileSync("src/app/(portal)/layout.tsx", "utf8");
    expect(layout).toContain('["Agenda Técnicos", "/portal/scheduling"]');
    expect(layout).toContain('["Agenda Técnicos", "/portal/field"]');
    expect(layout).toContain("technicianOnly");
    expect(layout).toContain("fieldNavigation");
  });

  it("links appointments and route stops to their ticket detail", () => {
    const agenda = readFileSync("src/app/(portal)/portal/scheduling/page.tsx", "utf8");
    const routes = readFileSync("src/app/(portal)/portal/routes/page.tsx", "utf8");
    expect(agenda).toContain('href={`/portal/tickets/${schedule.ticket_id}`}');
    expect(routes).toContain('/portal/tickets/${');
    for (const source of [agenda, routes]) expect(source).not.toContain('/portal/tickets?ticket=');
  });

  it("shows the existing requester page only for profiles with directory access", () => {
    const layout = readFileSync("src/app/(portal)/layout.tsx", "utf8");
    expect(layout).toContain('["Solicitantes", "/portal/collaborators"]');
    expect(layout).toContain("canViewRequesterDirectory");
    expect(navIconName("Solicitantes")).toBe("settings");
    expect(canViewCollaborators("SUPER_ADMIN")).toBe(true);
    expect(canViewCollaborators("ORG_ADMIN")).toBe(true);
    expect(canViewCollaborators("MANAGER")).toBe(true);
    expect(canViewCollaborators("AUDITOR")).toBe(true);
    expect(canViewCollaborators("DISPATCHER")).toBe(false);
    expect(canViewCollaborators("TECHNICIAN")).toBe(false);
    expect(canViewCollaborators("FINANCE")).toBe(false);
  });
});
