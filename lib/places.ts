import states from "@/public/data/states.json";

export type StateRow = (typeof states.states)[number];
export const STATES = states;
export const stateOf = (code: string) => states.states.find((s) => s.code === code);
/** States with their own budget, tax and bill records, beyond the Census figures every state has. */
export const DEEP = ["ca"];
export const params = () => states.states.map((s) => ({ state: s.code }));

export type BillPlace = {
  state?: string; name: string; index: string; file: (id: string) => string; first: string; second: string; firstPrefix: string; signer: string;
  about: Partial<Record<string, string>>; sent: string; summaryBy: string; roster?: (year: number) => string; ended: string;
};
export const FEDERAL: BillPlace = {
  name: "Congress", index: "bills.json", file: (id) => `bills/${id}.json`, first: "House", second: "Senate", firstPrefix: "H", signer: "president", sent: "On the president’s desk",
  summaryBy: "Written by the Congressional Research Service.", about: {}, ended: "",
};
export const CALIFORNIA: BillPlace = {
  state: "ca", name: "California Legislature", index: "states/ca/bills.json", file: (id) => `states/ca/bills/${id}.json`, first: "Assembly", second: "Senate", firstPrefix: "AB", signer: "governor", sent: "On the governor’s desk",
  summaryBy: "Written by the state’s Legislative Counsel.", roster: (y) => `states/ca/roster-${y}.json`, ended: "Not finished when the two-year session ended. They must be introduced again to move.",
  about: {
    president: "Both houses passed these. The governor can sign or veto them. A bill the governor does not act on becomes law.",
    passed: "At least one house passed these. Both must pass the same text before a bill goes to the governor.",
    law: "Signed by the governor, or enacted without a signature.",
    vetoed: "Rejected by the governor. Each one shows the governor’s reasons. Overriding a veto takes two-thirds of both houses.",
  },
};
