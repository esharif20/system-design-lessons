// How the site is built, for readers who care about the AI engineering. Static: nothing here reads a
// database or calls a model. Aggregates only, never book text (ADR 0008).
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AI_ACCESS, BUDGET, REVIEW_LIMITS } from "@/src/budget/budget.config";
import { usdToGbp } from "@/src/contracts";
import { CITATIONS, QUESTIONS, REPO, RETRIEVAL, source } from "./data";
import { Diagram } from "./Diagram";

export const metadata: Metadata = {
  title: "How it's built",
  description: "Retrieval evals, a citation checker, a reviewer agent that runs a simulator, and a hard spending cap.",
};

const pounds = (micros: number) => {
  const gbp = Math.round(usdToGbp(micros / 1_000_000) * 100) / 100;
  return `£${Number.isInteger(gbp) ? gbp : gbp.toFixed(2)}`;
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid gap-x-10 gap-y-4 border-t border-grid-major py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:py-14">
      <h2 id={`${id}-title`} className="t-h2">{title}</h2>
      <div className="t-body grid min-w-0 content-start gap-4 [&>p]:max-w-[68ch] [&>ul]:max-w-[68ch]">{children}</div>
    </section>
  );
}

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="text-accent underline hover:text-accent-hover">{children}</a>
);

export default function EngineeringPage() {
  const claims = CITATIONS.chapters.reduce((n, c) => n + c.claims, 0);
  const ours = CITATIONS.chapters.reduce((n, c) => n + c.ours, 0);
  return (
    <main className="flex-1">
      <div className="mx-auto w-full max-w-[75rem] px-[clamp(16px,2.5vw,40px)] pb-8 pt-10 lg:pt-16">
        <h1 className="t-h1">How it&rsquo;s built</h1>
        <p className="t-lede mt-3 max-w-[60ch]">
          A free site that teaches system design, with retrieval that is measured, citations that are checked, a
          reviewer that runs a simulator and a spending cap it cannot get past. The code is on <A href={REPO}>GitHub</A>.
        </p>

        <div className="mt-10">
          <Section id="architecture" title="Architecture">
            <Diagram />
            <p>
              The simulator is deterministic code, so the same design and seed give the same numbers. Models only
              ask questions and judge what code cannot. More in <A href={source("docs/ARCHITECTURE.md")}>the architecture notes</A> and{" "}
              <A href={`${REPO}/tree/main/docs/adr`}>the decision records</A>.
            </p>
          </Section>

          <Section id="retrieval" title="Retrieval evals">
            <p>
              Each arm answers the same {QUESTIONS} questions. Recall@k is the share of questions with a passage from
              the right pages in the top k. MRR rewards putting it first.
            </p>
            <div className="overflow-x-auto rounded-[10px] border border-grid-major" tabIndex={0} role="region" aria-label="Retrieval results">
              <table className="t-ui w-full border-collapse max-sm:text-[13px]">
                <thead>
                  <tr className="border-b border-grid-major text-left">
                    <th scope="col" className="px-2 py-2 font-semibold sm:px-3">Arm</th>
                    {["Recall@1", "Recall@5", "Recall@10", "MRR@10"].map((h) => (
                      <th key={h} scope="col" className={`px-2 py-2 text-right font-semibold sm:px-3 ${h === "Recall@10" ? "max-sm:hidden" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {RETRIEVAL.map((r) => (
                    <tr key={r.arm} className={`border-b border-grid-fine last:border-0 ${r.arm === "hybrid" ? "bg-[#eef0fb]" : ""}`}>
                      <th scope="row" className="px-2 py-2 text-left font-medium sm:px-3">{r.label}</th>
                      {[r.at1, r.at5, r.at10, r.mrr].map((v, i) => (
                        <td key={i} className={`num px-2 py-2 text-right sm:px-3 ${i === 2 ? "max-sm:hidden" : ""}`}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              The ablation: I had paid a model to write a context sentence for every chunk. Removing them left
              recall@5 at 100% and moved MRR from 0.920 to 0.925, so new books are indexed without them.
            </p>
            <p>
              Read these with care. {QUESTIONS} questions on one book is a small set. File Search is scored on the
              pages its answer cites, which is a looser measure than ours. No reranker has been tried.{" "}
              <A href={source("evals/REPORT.md")}>Full report</A>.
            </p>
          </Section>

          <Section id="citations" title="Citation checker">
            <p>
              Lessons are original writing that cites the book by chapter and section. A script pulls out each claim,
              retrieves passages for it and asks a small model whether the cited section supports it. A failing answer
              gets two more votes. Verdicts are cached by claim, so unchanged text costs nothing.
            </p>
            <p>
              On {CITATIONS.date} a local <code className="num">pnpm rag:cite</code> run covered{" "}
              <span className="num">{claims}</span> claims
              ({CITATIONS.chapters.map((c) => `${c.claims} in chapter ${c.chapter}`).join(", ")}) with{" "}
              <span className="num">{CITATIONS.failing}</span> failing. <span className="num">{ours}</span> of them are
              marked as our own reasoning, which is reported rather than judged. The CI job for this check skips while
              its database secret is unset.
            </p>
            <p>
              It earns its place: on one pass it failed 44 hover explanations that cited the wrong section, and each
              was moved, rewritten or marked as ours before shipping.
            </p>
          </Section>

          <Section id="reviewer" title="Reviewer with a simulator">
            <p>
              You submit a design first. A Claude Haiku reviewer then questions it, and it has tools: read the canvas,
              run the simulator at more load, look up a fact about the scenario. In data model scenarios it can also
              count what each query costs. It quotes numbers from those results.
            </p>
            <ul className="list-disc ps-5">
              <li>It never sees the rubric, the estimate bands or the reference answers, so it cannot leak them.</li>
              <li>
                Up to {REVIEW_LIMITS.turnsPerSession} turns a session, and {REVIEW_LIMITS.simulationsPerTurn} simulations
                and {REVIEW_LIMITS.factsPerTurn} fact lookups a reply.
              </li>
              <li>
                Code grades what code can. A Gemini grader marks the rest as yes or no checks. It has not been
                validated against human marks yet, and the site says so on every result.
              </li>
              {AI_ACCESS === "owner" && <li>Live AI is switched on for the site owner only, for now.</li>}
            </ul>
          </Section>

          <Section id="guardrails" title="Guardrails">
            <ul className="list-disc ps-5">
              <li>Book text lives in a private database. It never enters the repository, CI logs or traces.</li>
              <li>Question answering over the book is for the owner and is off in production.</li>
              <li>Hidden scenario answers are read only on the server. The browser never receives them.</li>
            </ul>
            <p>
              <A href={source("docs/adr/0008-book-content-and-copyright.md")}>The copyright decision</A>.
            </p>
          </Section>

          <Section id="costs" title="Costs and caps">
            <p>
              Hosting runs on free plans. The only money is AI calls, and each one reserves its worst case in a ledger
              before it is sent, then settles the exact cost.
            </p>
            <dl className="grid max-w-xl grid-cols-[1fr_auto] gap-x-6 gap-y-2">
              <dt>Monthly cap</dt><dd className="num text-right">{pounds(BUDGET.monthlyCapMicros)}</dd>
              <dt>Daily cap, everyone together</dt><dd className="num text-right">{pounds(BUDGET.dailyCapMicros)}</dd>
              <dt>AI sessions per person a day</dt><dd className="num text-right">{BUDGET.sessionsPerPersonPerDay}</dd>
              <dt>Email alerts at</dt><dd className="num text-right">{BUDGET.alertThresholds.map((t) => `${t}%`).join(", ")}</dd>
            </dl>
            <p>
              At 100% of the month, AI switches off for everyone but the owner. A full session is estimated at about 2p.{" "}
              <A href={source("docs/costs.md")}>Cost notes</A>.
            </p>
          </Section>

          <Section id="next" title="What's next">
            <ul className="list-disc ps-5">
              {/* The pattern catalogue, approach feedback and tutor shipped with /practice; these are still ahead. */}
              <li>Capstone scenarios for chapter 3, then the chapters after it.</li>
              <li>AI Engineering as the second book on the shelf.</li>
              <li>Calibrating the AI grade against human marks; until then every grade says it is unvalidated.</li>
            </ul>
          </Section>
        </div>
      </div>
    </main>
  );
}
