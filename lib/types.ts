export type Node = {
  id?: string; name: string; path: string; official?: string;
  org?: string; amount: number; prior: number; residual?: boolean; children?: Node[];
};
export type Period = { asOf: string; fiscalYear: number; label: string; purpose: Node; agency: Node; revenue: Node };
export type Evidence = {
  path: string; fiscalYear: number; accounts: string[];
  recipients?: { name: string; amount: number; id: string | null }[];
  awards?: { kind: string; awardId: string; recipient: string; amount: number; description: string; key: string }[];
  documents: { title: string; url: string; date: string; type: string }[];
};

export type Tally = { chamber: string; yes: number; no: number; byParty: Record<string, [number, number]> };
export type Vote = Tally & { id: string; question: string; result: string; date: string; url: string; cast?: Record<"Y" | "N" | "-", number[]> };
export type Stage = "law" | "vetoed" | "president" | "both" | "house" | "senate" | "floor" | "expired";
export type BillRow = {
  id: string; congress: number; number: string; title: string; topic: string | null; stage: Stage; date: string; lead: string;
  names?: string[]; cbo: boolean; weight: number; ceremonial: boolean; scheduled: boolean; vote: Tally | null;
};
export type BillIndex = { updated: string; congress: number; ends: string; filed: number; scheduleWeek: string | null; bills: BillRow[] };
export type Bill = {
  id: string; congress: number; number: string; title: string; url: string; introduced: string; topic: string | null; stage: Stage; law: string | null;
  sponsor: { name: string; party?: string; state?: string }; cosponsors: number; latest: { date: string; text: string };
  steps: { step: string; date: string; text: string }[]; summary: { of: string; date: string; text: string[] } | null;
  cbo: { title: string; note: string; url: string; date: string }[]; votes: Vote[];
  names: string[]; outdated: boolean; sections: { kind: string; url: string; heads: string[]; count: number } | null;
  veto?: string[] | null; money?: { spends: boolean; reviewed: boolean; tax: boolean } | null;
};

export type StateFile = { code: string; name: string; fiscalYear: number; taxYear: number; spending: Node; revenue: Node; taxes: Node };
export type CaBudget = { year: string; signed: string | null; url: string; stateFunds: number; tree: Node; general: { year: string; revenue: number; spending: number }[]; updated: string };
export type Dept = {
  code: string; name: string; about: string[]; staff: number | null; url: string; programs: Record<string, string[]>;
  classes: [string, number][]; funds: [string, number][];
};
export type Vendors = { from: string; to: string; vendors: [name: string, amount: number, what: string][] };
