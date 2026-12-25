export type Bar = { name: React.ReactNode; value: number; text: string; note?: React.ReactNode };

/** Labelled bars on one scale. Amounts below zero get no bar. */
export default function Bars({ rows }: { rows: Bar[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className="bars">
      {rows.map((r, i) => <li key={i}><span>{r.name}{r.note && <small>{r.note}</small>}</span><span className="amt">{r.text}</span><i style={{ width: `${(Math.max(0, r.value) / max) * 100}%` }} /></li>)}
    </ol>
  );
}
