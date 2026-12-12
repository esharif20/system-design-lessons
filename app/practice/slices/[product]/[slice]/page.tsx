import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { parseSliceId, sliceId } from "@/src/content/slices";
import { TOUR_SLICE } from "@/src/home/loop";
import { GuidedBuild } from "@/src/tour/GuidedBuild";
import { tourRound } from "@/src/tour/round";
import { ScenarioShell } from "@/src/scenario/ScenarioShell";
import { variantId } from "@/src/scenario/variants";
import { revealLineFor, toView } from "@/src/scenario/view";
import { BuildMode } from "@/src/slices/BuildMode";
import { buildDoc } from "@/src/slices/doc";
import { sliceHref, sliceQuery } from "@/src/slices/route";

type Params = Promise<{ product: string; slice: string }>;
type Search = Promise<{ [key: string]: string | string[] | undefined }>;

export const metadata: Metadata = { title: "Interview slice" };

// GH-93: one slice at a level and seed, in interview mode (the scenario flow) or build mode (open book).
async function Slice({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { product, slice } = await params;
  const search = await searchParams;
  const q = sliceQuery(search);
  const id = variantId(sliceId(product, slice, q.level), q.seed);
  let loaded;
  try {
    loaded = loadScenario(id);
  } catch {
    notFound();
  }
  const view = toView(loaded);
  if (loaded.disguise) {
    // GH-106: the twin names the lesson it taught, taken from the slice it points at.
    const { product: p, slice: sl } = parseSliceId(`${loaded.disguise.revealsAs}.${q.level}`);
    const taught = loadScenario(sliceId(p, sl, q.level));
    const best = [...taught.referenceSolutions].sort((a, b) => b.rank - a.rank)[0];
    view.revealLine = revealLineFor(taught.product!.title, best.title);
  }
  if (q.mode === "interview") return <ScenarioShell key={view.id} scenario={view} />;
  // GH-108: the guided first run is build mode on the one slice whose parts the tour knows.
  if (search.guided === "1" && q.mode === "build" && loaded.id === TOUR_SLICE) {
    const tour = tourRound(loaded, loadHidden(id));
    return <GuidedBuild key={`${view.id}:guided`} doc={buildDoc(tour.pub, tour.hidden)} scenario={{ ...toView(tour.pub), id: `${view.id}:build` }} interviewHref={sliceHref(product, slice, { ...q, mode: "interview" })} />;
  }
  // Build mode hands every fact to the page on purpose: it is the open-book half. Its board is kept
  // apart from the interview's, so one mode never starts with the other's design.
  return <BuildMode key={view.id} doc={buildDoc(loaded, loadHidden(id))} scenario={{ ...view, id: `${view.id}:build` }} interviewHref={sliceHref(product, slice, { ...q, mode: "interview" })} />;
}

// Params are runtime data, so they are read inside Suspense, as on the chapter scenario page.
export default function SlicePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<div className="grid h-screen place-items-center font-mono text-sm text-neutral-500">Loading the round</div>}>
      <Slice params={params} searchParams={searchParams} />
    </Suspense>
  );
}
