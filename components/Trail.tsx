import Link from "next/link";

export type Step = { label: string; href?: string; onClick?: () => void };
const Chevron = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={back ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** Breadcrumbs. The last step is where you are; Back goes to the one before it. */
export default function Trail({ steps }: { steps: Step[] }) {
  const up = steps[steps.length - 2];
  const go = (s: Step, inner: React.ReactNode, props: { className?: string; "aria-label"?: string } = {}) =>
    s.href ? <Link href={s.href} {...props}>{inner}</Link> : <button onClick={s.onClick} {...props}>{inner}</button>;
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      {up && go(up, <Chevron back />, { className: "back", "aria-label": `Back to ${up.label}` })}
      <ol>
        {steps.map((s, i) => (
          <li key={i}>{i < steps.length - 1 ? <>{go(s, s.label)}<Chevron /></> : <span aria-current="location">{s.label}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}
