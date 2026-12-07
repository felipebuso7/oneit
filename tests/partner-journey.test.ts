import { describe, expect, it } from "vitest";
import { confirmsPartnerEvent, partnerTransitions } from "../src/lib/field-service/partner-journey";

describe("marcos persistidos da visita", () => {
  it("encadeia as transições do aceite ao checkout", () => {
    const transitions = Object.values(partnerTransitions);
    expect(transitions[0].from).toBe("ASSIGNED");
    for (let index = 1; index < transitions.length; index++) {
      expect(transitions[index].from).toBe(transitions[index - 1].to);
    }
    expect(transitions.at(-1)?.to).toBe("DONE");
  });

  it("não confirma checkout com execução salva ou resposta ausente", () => {
    expect(confirmsPartnerEvent("CHECK_OUT", { status: "IN_SERVICE" })).toBe(false);
    expect(confirmsPartnerEvent("CHECK_OUT")).toBe(false);
    expect(confirmsPartnerEvent("CHECK_OUT", { status: "COMPLETED" })).toBe(true);
  });

  it("exige aceite persistido além do status de despacho", () => {
    expect(confirmsPartnerEvent("ACCEPT", { status: "DISPATCHED" })).toBe(false);
    expect(confirmsPartnerEvent("ACCEPT", { status: "DISPATCHED", partner_accepted: true })).toBe(true);
  });
});
