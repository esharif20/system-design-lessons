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

const lp = diagrams["load-parameters"];
// The book's Twitter figures (DDIA 1e, ch. 1, Describing Load).
const twitter = { readsPerSecond: lp.operations[0].perSecond, postsPerSecond: lp.fanout.postsPerSecond, averageFollowers: lp.fanout.averageFollowers };

export const ch01: ChapterOutline = {
  blocks: [
    { ...datasystemsBlock, source: "book" },
    { ...reliabilityBlock, source: "book" },
    { ...maintainabilityBlock, source: "book" },
    growthBlock,
    { scene: fanout, title: "Twitter's home timelines", covers: ["3.3", "3.4", "3.5", "3.6"], featured: true, metrics: (audience) => fanoutMetrics(twitter, audience), slider: 10_000 },
    latencyBlock,
    scalingBlock,
  ],
};
