export const partnerTransitions = {
  ACCEPT: { from: "ASSIGNED", to: "ACCEPTED", status: "DISPATCHED" },
  TRAVEL_STARTED: { from: "ACCEPTED", to: "TRAVELING", status: "TRAVELING" },
  CHECK_IN: { from: "TRAVELING", to: "CHECKED_IN", status: "CHECKED_IN" },
  SUBMIT: { from: "CHECKED_IN", to: "SUBMITTED", status: "IN_SERVICE" },
  CHECK_OUT: { from: "SUBMITTED", to: "DONE", status: "COMPLETED" },
} as const;

export type PartnerEvent = keyof typeof partnerTransitions;
export type PartnerStep = (typeof partnerTransitions)[PartnerEvent]["from" | "to"];

export function confirmsPartnerEvent(event: PartnerEvent, context?: { status?: string; partner_accepted?: boolean }) {
  return context?.status === partnerTransitions[event].status
    && (event !== "ACCEPT" || context.partner_accepted === true);
}
