import { Suspense } from "react";
import { notFound } from "next/navigation";
import { loadScenario, loadTerms } from "@/src/content";
import { publicTerms } from "@/src/content/public";
import { revisits } from "@/src/explainer/links";
import { CHAPTERS } from "@/src/scene/chapters";
import { loadLesson } from "@/src/scene/load";
import { ScenarioShell } from "@/src/scenario/ScenarioShell";
import { toView } from "@/src/scenario/view";

type Params = Promise<{ book: string; chapter: string; scenario: string }>;

async function Scenario({ params }: { params: Params }) {
  const { book, chapter, scenario } = await params;
  const n = Number(chapter.replace(/^ch0*/, ""));
  if (!Number.isInteger(n) || n < 1) notFound();
  let view;
  try {
    const loaded = loadScenario(`${book}.${n}.${scenario}`);
    view = toView(loaded);
    const lesson = loadLesson(book, n);
    const outline = CHAPTERS[`${book}/${n}`];
    if (lesson && outline) view.revisit = revisits({ book, n }, lesson, outline.blocks, publicTerms(loadTerms(book, n)), { ...loaded, href: "" });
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
