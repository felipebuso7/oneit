import { describe, expect, it } from "vitest";
import { ticketStatusOptions } from "@/lib/tickets/manual-transition";

const ticket = {
  can_manage: true,
  is_master: false,
  administrative_status: "AWAITING_TRIAGE",
  operational_status: "NEW",
};

describe("manual ticket transitions", () => {
  it("offers triage and explicit cancellation for a new ticket", () => {
    expect(ticketStatusOptions(ticket).map(({ action }) => action)).toEqual(["triage", "cancel"]);
  });

  it("restricts access and material holds to their workflow states", () => {
    expect(ticketStatusOptions({ ...ticket, operational_status: "ON_SITE" }).map(({ action }) => action)).toEqual(["access"]);
    expect(ticketStatusOptions({ ...ticket, operational_status: "IN_PROGRESS" }).map(({ action }) => action)).toEqual(["customer", "material"]);
  });

  it("requires a current persisted pending period before resuming", () => {
    const pending = { ...ticket, operational_status: "PENDING_ACCESS" };
    expect(ticketStatusOptions(pending).some(({ action }) => action === "resume")).toBe(false);
    expect(ticketStatusOptions({ ...pending, pendingStatus: "PENDING_ACCESS" })).toContainEqual(
      expect.objectContaining({ action: "resume", reason: true }),
    );
  });

  it("preserves the master cancellation exception and denies unmanaged tickets", () => {
    const closed = { ...ticket, administrative_status: "CLOSED" };
    expect(ticketStatusOptions(closed)).toEqual([]);
    expect(ticketStatusOptions({ ...closed, is_master: true }).map(({ action }) => action)).toEqual(["cancel"]);
    expect(ticketStatusOptions({ ...ticket, can_manage: false, is_master: true })).toEqual([]);
    expect(ticketStatusOptions({ ...ticket, operational_status: "CANCELLED", is_master: true })).toEqual([]);
  });
});
