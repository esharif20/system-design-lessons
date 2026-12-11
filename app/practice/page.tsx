import type { Metadata } from "next";
import Link from "next/link";
import { Catalogue } from "@/src/practice/Catalogue";
import { lessonsFor } from "@/src/explainer/data";
import { capstones, catalogue, realSystems } from "@/src/practice/data";

export const metadata: Metadata = { title: "Practice", description: "What to practise next, and short system design problems by pattern, run in a simulator." };

export default function PracticePage() {
  const { patterns, problems } = catalogue();
  const learn = Object.fromEntries(patterns.map((p) => [p.id, lessonsFor(p.id)[0]]));
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto grid w-full max-w-(--frame) gap-6 px-[clamp(16px,2.5vw,40px)] pb-16 pt-6 lg:pt-8">
        <header className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <h1 className="t-h2">Practice</h1>
          <p className="t-ui text-muted">Small problems, one idea at a time. Change a design, run it, and see which approach you took.</p>
        </header>
        <Catalogue patterns={patterns} problems={problems} systems={realSystems()} learn={learn} />
        <section aria-labelledby="capstones-title" className="mt-4">
          <h2 id="capstones-title" className="t-h3">Capstones</h2>
          <p className="t-ui mt-1 text-muted">Full chapter scenarios: clarify, estimate, draw, run and defend a design.</p>
          <ul className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
            {capstones().map((c) => (
              <li key={c.href}>
                <Link href={c.href} className="flex h-full flex-col justify-between gap-2 rounded-[10px] border border-grid-major bg-paper p-4 transition-colors hover:border-ink">
                  <span className="t-ui font-semibold">{c.title}</span>
                  <span className="t-caption">Chapter <span className="num">{c.chapter}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
