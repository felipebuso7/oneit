import { describe, expect, it } from "vitest";
import { canOfferTicketCancellation } from "../src/lib/tickets/queue-permissions";

const ticket = { can_manage: true, is_master: false, administrative_status: "OPEN", operational_status: "NEW" };

describe("oferta contextual de cancelamento", () => {
  it.each(["NEW", "SCHEDULED", "ASSIGNED"])("permite %s ao perfil de gestão", (operational_status) => {
    expect(canOfferTicketCancellation({ ...ticket, operational_status })).toBe(true);
  });

  it("exige permissão na organização e reserva encerrados ao administrador master", () => {
    expect(canOfferTicketCancellation({ ...ticket, can_manage: false, is_master: true })).toBe(false);
    expect(canOfferTicketCancellation({ ...ticket, administrative_status: "CLOSED" })).toBe(false);
    expect(canOfferTicketCancellation({ ...ticket, administrative_status: "CLOSED", is_master: true })).toBe(true);
  });

  it("não oferece cancelamento repetido ou durante a execução para gestão comum", () => {
    expect(canOfferTicketCancellation({ ...ticket, operational_status: "CANCELLED", is_master: true })).toBe(false);
    expect(canOfferTicketCancellation({ ...ticket, operational_status: "IN_PROGRESS" })).toBe(false);
  });
});
