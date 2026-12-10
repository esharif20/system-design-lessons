// Chapter 1 as a scene-led lesson: lesson.md sets the order and the words; each scene block takes
// over the lesson steps it covers. Steps no scene covers yet show their lesson text.
import { fanoutMetrics } from "@/src/scene/bind";
import type { ChapterOutline } from "@/src/scene/types";
import diagrams from "./diagrams.json";
import { fanout } from "./scenes/fanout";
import { datasystemsBlock } from "./scenes/datasystems";
import { growthBlock } from "./scenes/growth";
import { latencyBlock } from "./scenes/latency";
import { scalingBlock } from "./scenes/scaling";
import { maintainabilityBlock } from "./scenes/maintainability";
import { reliabilityBlock } from "./scenes/reliability";

const BOOK_NOTE = "Packets illustrate. Numbers marked (example) or (illustration) are ours; the rest are the book's.";

const lp = diagrams["load-parameters"];
// The book's Twitter figures (DDIA 1e, ch. 1, Describing Load).
const twitter = { readsPerSecond: lp.operations[0].perSecond, postsPerSecond: lp.fanout.postsPerSecond, averageFollowers: lp.fanout.averageFollowers };

export const ch01: ChapterOutline = {
  blocks: [
    // The legend says whose numbers a block shows (GH-35): book blocks mark every number of ours.
    { ...datasystemsBlock, source: "book", sourceNote: BOOK_NOTE },
    { ...reliabilityBlock, source: "book", sourceNote: "Packets illustrate. Server counts and busy levels are examples, as are numbers marked (example); the rest are the book's." },
    { ...maintainabilityBlock, source: "book", sourceNote: BOOK_NOTE },
    { ...growthBlock, sourceNote: "Packets illustrate. Load, busy levels and p99 come from the simulator; the growth examples in the text are the book's." },
    {
      scene: fanout, title: "Twitter's home timelines", covers: ["3.3", "3.4", "3.5", "3.6"], featured: true, metrics: (audience) => fanoutMetrics(twitter, audience), slider: 5_000_000,
      sourceNote: "Packets illustrate. Twitter's rates and follower counts are the book's; loads and p99 come from the simulator.",
    },
    { ...latencyBlock, sourceNote: "Packets illustrate. The agreement's targets are the book's; the bars and their percentiles are our example requests; the rest come from the simulator." },
    { ...scalingBlock, sourceNote: "Packets illustrate. The two systems with the same throughput are the book's; busy levels and p99 come from the simulator." },
  ],
};
