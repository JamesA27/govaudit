export type Node = {
  id?: string; name: string; path: string; official?: string;
  org?: string; amount: number; prior: number; residual?: boolean; children?: Node[];
};
export type Period = { asOf: string; fiscalYear: number; label: string; purpose: Node; agency: Node; revenue: Node };
export type Evidence = {
  path: string; fiscalYear: number; accounts: string[];
  recipients?: { name: string; amount: number; id: string | null }[];
  total?: number; count?: { contracts: number; grants: number; direct: number }; states?: [string, number][];
  awards?: { kind: string; awardId: string; recipient: string; amount: number; description: string; key: string; recipientId?: string | null }[];
  documents: { title: string; url: string; date: string; type: string }[];
};
export type Source = { name: string; url: string };
export type Benefit = {
  count: number; unit: string; asOf: string; rounded?: boolean; perHead?: boolean; note?: string; source: Source;
  average?: { amount: number; per: string }; trend?: { label: string; rows: [year: number, count: number][] };
  breakdowns: { title: string; asOf?: string; averagePer?: string; note?: string; source?: Source; rows: [label: string, count: number, average?: number][] }[];
};
export type Benefits = { updated: string; index: Record<string, string>; programs: Record<string, Benefit> };
export type Award = {
  key: string; id: string; kind: "contract" | "grant"; description: string; amount: number; ceiling: number | null; start: string | null; end: string | null;
  agency: string | null; product: string | null; competed: boolean | null; why: string | null; offers: number | null; pricing: string | null; program: string | null;
  goal: string | null; passedOn: [count: number, amount: number] | null; changes?: number; ended?: [date: string, what: string, amount: number][];
};
export type Recipient = {
  id: string; name: string; uei: string | null; kind: string | null; fiscalYear: number; updated: string; parent: string | null; city: string | null; state: string | null; country: string | null;
  amount: number; contracts: number; years: [number, number][]; agencies: [string, number][]; bought: [string, number][]; programs: [string, number][];
  competition?: { total: number; yes: number; no: number }; pricing?: { fixed: number; cost: number; hours: number }; awards: Award[];
};
export type RecipientRow = { id: string; name: string; kind: string | null; state: string | null; amount: number; contracts: number; notCompeted: number | null; lines: [path: string, amount: number][]; company?: string };
export type CompanyRow = { id: string; name: string; amount: number; contracts: number; registrations: number; notCompeted: number | null };
export type RecipientIndex = { updated: string; fiscalYear: number; rows: RecipientRow[]; companies: CompanyRow[] };
export type Company = Pick<Recipient, "id" | "name" | "fiscalYear" | "updated" | "amount" | "contracts" | "agencies" | "bought" | "programs" | "awards"> & {
  note: string | null; registrations: [id: string, name: string, amount: number][]; competition: NonNullable<Recipient["competition"]>; pricing: NonNullable<Recipient["pricing"]>;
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
