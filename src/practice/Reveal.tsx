// The other ways to solve it and the common mistakes, shown after a first run or on request.
import type { Problem } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { Prose } from "./Prose";

// A wrong design's text may quote numbers from its own run (%{name}); without a run they read as
// "a figure from the run", never as a raw placeholder.
export const plain = (md: string) => md.replace(/%\{[A-Za-z0-9_.-]+\}/g, "the figure in the run");

export function Reveal({ problem, yours, why, terms }: { problem: Pick<Problem, "approaches" | "wrong">; yours?: string; why: Record<string, string>; terms: Terms }) {
  const groups = [
    { title: "Other approaches", items: problem.approaches.filter((a) => a.id !== yours).sort((a, b) => b.rank - a.rank).map((a) => ({ id: a.id, title: a.title, md: plain(a.tradeoffsMd) })) },
    { title: "Common wrong turns", items: problem.wrong.filter((w) => w.id !== yours).map((w) => ({ id: w.id, title: w.title, md: plain(why[w.id] ?? w.whyMd) })) },
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {groups.map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="t-h3">{g.title}</h2>
          <ul className="mt-3 grid gap-3">
            {g.items.map((it) => (
              <li key={it.id} className="rounded-[10px] border border-grid-major bg-paper p-4">
                <h3 className="t-title">{it.title}</h3>
                <div className="t-ui mt-2"><Prose md={it.md} terms={terms} /></div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
