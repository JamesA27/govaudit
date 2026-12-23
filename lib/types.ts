export type Node = {
  id?: string; name: string; path: string; official?: string;
  amount: number; prior: number; residual?: boolean; children?: Node[];
};
export type Period = { asOf: string; fiscalYear: number; label: string; purpose: Node; agency: Node; revenue: Node };
export type Evidence = {
  path: string; fiscalYear: number; accounts: string[];
  recipients?: { name: string; amount: number; id: string | null }[];
  awards?: { kind: string; awardId: string; recipient: string; amount: number; description: string; key: string }[];
  documents: { title: string; url: string; date: string; type: string }[];
};
