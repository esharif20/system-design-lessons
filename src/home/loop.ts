// The product in five beats, shown under the hero and walked through by the tour (GH-107).
import { sliceHref } from "@/src/slices/route";

export const TOUR_SLICE = "slice.url-shortener.redirect-storm.mid";
// The pilot runs at mid level (M16).
export const SLICE_HREF = sliceHref("url-shortener", "redirect-storm", { level: "mid" });

export const loopSteps = [
  { title: "Draw", body: "Place typed parts on a whiteboard and join them with arrows." },
  { title: "Run", body: "A real simulator runs your board against the load, in your browser." },
  { title: "Call it", body: "Commit to a claim: where it breaks and which box goes first." },
  { title: "Verdict", body: "The run marks your call against the numbers, exactly." },
  { title: "Progress", body: "Every call adds to a running score of how well you know your designs." },
] as const;
