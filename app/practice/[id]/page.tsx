import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TIER_LABEL } from "@/src/practice/filter";
import { problemPage } from "@/src/practice/data";
import { Limits } from "@/src/practice/Limits";
import { ModelBoard } from "@/src/practice/ModelBoard";
import { PredictQuestion } from "@/src/practice/PredictQuestion";
import { ProblemBoard } from "@/src/practice/ProblemBoard";
import { SpotQuestion } from "@/src/practice/SpotQuestion";
import { TutorProvider } from "@/src/practice/tutorClient";
import { Prose } from "@/src/practice/Prose";
import { citation } from "@/src/explainer/parse";

type Params = Promise<{ id: string }>;

export const metadata: Metadata = { title: "Practice problem" };

async function Problem({ params }: { params: Params }) {
  const page = problemPage((await params).id);
  if (!page) notFound();
  const { problem, pattern, terms } = page;
  return (
    <div className="mx-auto grid w-full max-w-(--frame) gap-6 px-[clamp(16px,2.5vw,40px)] pb-16 pt-6 lg:pt-10">
      <header className="grid gap-3">
        <p className="t-ui"><Link href="/practice" className="text-accent underline">All practice</Link></p>
        <h1 className="t-h1">{problem.title}</h1>
        <p className="t-caption">{pattern.title} · {TIER_LABEL[problem.tier]} · <span className="num">{problem.minutes}</span> minutes</p>
        <div className="t-body max-w-[68ch]"><Prose md={problem.briefMd} terms={terms} /></div>
        <p className="t-caption">{problem.refs.map(citation).join("; ")}</p>
      </header>
      {/* Keyed so that moving between problems starts afresh, with a new tutor session. */}
      <TutorProvider key={problem.id} problemId={problem.id}>
      {problem.predict ? (
        <PredictQuestion key={problem.id} problem={problem} terms={terms} fix={problem.approaches.length > 0 ? <ProblemBoard problem={problem} terms={terms} /> : undefined} />
      ) : problem.spot ? (
        <SpotQuestion key={problem.id} problem={problem} terms={terms} />
      ) : problem.grading === "model" ? (
        <ModelBoard key={problem.id} problem={problem} terms={terms} />
      ) : (
        <ProblemBoard key={problem.id} problem={problem} terms={terms} />
      )}
      </TutorProvider>
      <Limits limits={problem.limitsMd} terms={terms} />
    </div>
  );
}

// params is read inside Suspense so the shell can be served instantly, as on the scenario page.
export default function ProblemPage({ params }: { params: Params }) {
  return (
    <main className="flex-1 overflow-x-clip bg-[#f3f5f9]">
      <Suspense fallback={<p className="t-ui p-8 text-muted">Loading the problem</p>}>
        <Problem params={params} />
      </Suspense>
    </main>
  );
}
