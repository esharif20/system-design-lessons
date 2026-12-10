import type { Metadata } from "next";
import Link from "next/link";
import { Catalogue } from "@/src/practice/Catalogue";
import { lessonsFor } from "@/src/explainer/data";
import { capstones, catalogue } from "@/src/practice/data";

export const metadata: Metadata = { title: "Practice", description: "Short system design problems by pattern, run in a simulator." };

export default function PracticePage() {
  const { patterns, problems } = catalogue();
  const learn = Object.fromEntries(patterns.map((p) => [p.id, lessonsFor(p.id)[0]]));
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto grid w-full max-w-(--frame) gap-10 px-[clamp(16px,2.5vw,40px)] pb-16 pt-8 lg:pt-12">
        <header>
          <h1 className="t-h1">Practice</h1>
          <p className="t-lede mt-2 max-w-[60ch]">Small problems, one idea at a time. Change a design, run it, and see which approach you took.</p>
        </header>
        <Catalogue patterns={patterns} problems={problems} learn={learn} />
        <section aria-labelledby="capstones-title">
          <h2 id="capstones-title" className="t-h2">Capstones</h2>
          <p className="t-ui mt-1 text-muted">Full chapter scenarios: clarify, estimate, draw, run and defend a design.</p>
          <ul className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {capstones().map((c) => (
              <li key={c.href}>
                <Link href={c.href} className="flex h-full flex-col rounded-[10px] border border-grid-major bg-paper p-4 transition-colors hover:border-ink">
                  <span className="t-title">{c.title}</span>
                  <span className="t-caption mt-2">Chapter <span className="num">{c.chapter}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
