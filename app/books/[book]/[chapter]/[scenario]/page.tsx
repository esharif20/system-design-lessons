import { Suspense } from "react";
import { notFound } from "next/navigation";
import { loadScenario, loadTerms } from "@/src/content";
import { publicTerms } from "@/src/content/public";
import { revisits } from "@/src/explainer/links";
import { CHAPTERS } from "@/src/scene/chapters";
import { loadLesson } from "@/src/scene/load";
import { ScenarioShell } from "@/src/scenario/ScenarioShell";
import { variantId } from "@/src/scenario/variants";
import { toView } from "@/src/scenario/view";

type Params = Promise<{ book: string; chapter: string; scenario: string }>;
type Search = Promise<{ [key: string]: string | string[] | undefined }>;

async function Scenario({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { book, chapter, scenario } = await params;
  // GH-89: ?v=<seed> picks a seeded variant; none, or 1, is the authored scenario.
  const v = (await searchParams).v;
  const seed = typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : 1;
  const n = Number(chapter.replace(/^ch0*/, ""));
  if (!Number.isInteger(n) || n < 1) notFound();
  let view;
  try {
    const loaded = loadScenario(variantId(`${book}.${n}.${scenario}`, seed));
    view = toView(loaded);
    const lesson = loadLesson(book, n);
    const outline = CHAPTERS[`${book}/${n}`];
    if (lesson && outline) view.revisit = revisits({ book, n }, lesson, outline.blocks, publicTerms(loadTerms(book, n)), { ...loaded, href: "" });
  } catch {
    notFound();
  }
  // Keyed by the variant id, so another variant starts a fresh attempt rather than keeping this one's state.
  return <ScenarioShell key={view.id} scenario={view} />;
}

// Params are runtime data, so they are read inside Suspense for Next to prerender the shell.
export default function ScenarioPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<div className="grid h-screen place-items-center font-mono text-sm text-neutral-500">Loading the scenario</div>}>
      <Scenario params={params} searchParams={searchParams} />
    </Suspense>
  );
}
