import { Suspense } from "react";
import { notFound } from "next/navigation";
import { loadScenario } from "@/src/content";
import { ScenarioShell } from "@/src/scenario/ScenarioShell";
import { toView } from "@/src/scenario/view";

type Params = Promise<{ book: string; chapter: string; scenario: string }>;

async function Scenario({ params }: { params: Params }) {
  const { book, chapter, scenario } = await params;
  const n = Number(chapter.replace(/^ch0*/, ""));
  if (!Number.isInteger(n) || n < 1) notFound();
  let view;
  try {
    view = toView(loadScenario(`${book}.${n}.${scenario}`));
  } catch {
    notFound();
  }
  return <ScenarioShell scenario={view} />;
}

// Params are runtime data, so they are read inside Suspense for Next to prerender the shell.
export default function ScenarioPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="grid h-screen place-items-center font-mono text-sm text-neutral-500">Loading the scenario</div>}>
      <Scenario params={params} />
    </Suspense>
  );
}
