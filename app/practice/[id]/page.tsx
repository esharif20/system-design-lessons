import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TIER_LABEL } from "@/src/practice/filter";
import { problemPage } from "@/src/practice/data";
import { Limits } from "@/src/practice/Limits";
import { LabBoard } from "@/src/practice/lab/LabBoard";
import { ModelBoard } from "@/src/practice/ModelBoard";
import { PredictQuestion } from "@/src/practice/PredictQuestion";
import { ProblemBoard } from "@/src/practice/ProblemBoard";
import { SpotQuestion } from "@/src/practice/SpotQuestion";
import { TutorProvider } from "@/src/practice/tutorClient";
import { Prose } from "@/src/practice/Prose";
import type { Frame } from "@/src/practice/workspace/Workspace";
import { citation } from "@/src/explainer/parse";
import { loadProblems } from "@/src/problems/load";

type Params = Promise<{ id: string }>;

export const metadata: Metadata = { title: "Practice problem" };

// Previous and next follow the catalogue's order: pattern by pattern, then by file name.
function neighbours(id: string): Pick<Frame, "prev" | "next"> {
  const all = loadProblems().map(({ id, title }) => ({ id, title }));
  const i = all.findIndex((p) => p.id === id);
  return { ...(i > 0 ? { prev: all[i - 1] } : {}), ...(i >= 0 && i < all.length - 1 ? { next: all[i + 1] } : {}) };
}

async function Problem({ params }: { params: Params }) {
  const page = problemPage((await params).id);
  if (!page) notFound();
  const { problem, pattern, terms } = page;
  const frame: Frame = {
    id: problem.id,
    title: problem.title,
    pattern: pattern.title,
    tier: TIER_LABEL[problem.tier],
    minutes: problem.minutes,
    ...neighbours(problem.id),
    brief: (
      <div className="grid gap-5">
        <div className="t-body text-[16px] leading-[1.6]"><Prose md={problem.briefMd} terms={terms} /></div>
        <p className="t-caption">{[...new Set(problem.refs.map(citation))].join("; ")}</p>
        <Limits limits={problem.limitsMd} terms={terms} />
      </div>
    ),
  };
  return (
    // Keyed so that moving between problems starts afresh, with a new tutor session.
    <TutorProvider key={problem.id} problemId={problem.id}>
      {problem.predict ? (
        <PredictQuestion key={problem.id} problem={problem} terms={terms} frame={frame} fix={problem.approaches.length > 0 ? <ProblemBoard problem={problem} terms={terms} frame={frame} /> : undefined} />
      ) : problem.spot ? (
        <SpotQuestion key={problem.id} problem={problem} terms={terms} frame={frame} />
      ) : problem.grading === "lab" ? (
        <LabBoard key={problem.id} problem={problem} terms={terms} frame={frame} />
      ) : problem.grading === "model" ? (
        <ModelBoard key={problem.id} problem={problem} terms={terms} frame={frame} />
      ) : (
        <ProblemBoard key={problem.id} problem={problem} terms={terms} frame={frame} />
      )}
    </TutorProvider>
  );
}

// params is read inside Suspense so the shell can be served instantly, as on the scenario page. The
// workspace covers the whole window, so the page itself never scrolls.
export default function ProblemPage({ params }: { params: Params }) {
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <Suspense fallback={<div className="fixed inset-0 z-50 bg-[#f3f5f9]"><p className="t-ui p-8 text-muted">Loading the problem</p></div>}>
        <Problem params={params} />
      </Suspense>
    </main>
  );
}
