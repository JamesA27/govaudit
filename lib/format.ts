/** $1.67 trillion, $95.4 billion, $420 million */
export function money(v: number, style: "long" | "short" = "short") {
  const a = Math.abs(v), sign = v < 0 ? "−" : "";
  const [d, long, s] = a >= 999.5e9 ? [1e12, " trillion", "T"] : a >= 999.5e6 ? [1e9, " billion", "B"] : a >= 999.5e3 ? [1e6, " million", "M"] : [1, "", ""];
  const n = a / d;
  const digits = d === 1 ? 0 : d === 1e12 ? 2 : n >= 100 ? 0 : 1;
  return `${sign}$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${style === "long" ? long : s}`;
}
export const dollars = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
export const pct = (v: number, digits = 1) => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%`;
export function change(now: number, prior: number) {
  if (now <= 0 || prior <= 0) return null; // a percent change through zero is meaningless
  const c = ((now - prior) / prior) * 100;
  if (Math.abs(c) > 300) return null;
  return `${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c).toFixed(Math.abs(c) < 10 ? 1 : 0)}%`;
}
export const day = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
export const titleCase = (s: string) =>
  s === s.toUpperCase()
    ? s.toLowerCase().replace(/(^|[\s(/&.-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Inc|Lp|Nys|Tx|Pa|Usa|Bae|Dba)\b/g, (m) => (m === "Inc" ? m : m.toUpperCase()))
    : s;
/** 63.4 million, 933,555 */
export const count = (v: number) =>
  Math.abs(v) >= 999_500 ? `${(v / 1e6).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} million` : Math.round(v).toLocaleString("en-US");
export const month = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });
