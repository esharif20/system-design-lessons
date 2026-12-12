// GH-119: how many reads a cache or CDN answers, shown with its reason. The work decides it, so nobody
// types it. A named profile's service time is on its card (src/workings/ProfileCard.tsx).
import type { GraphNode } from "@/src/contracts/graph";
import { hitLine, type Hit } from "./work";

export function HitRate({ node, hit }: { node: GraphNode; hit?: Hit }) {
  if (node.type !== "cache" && node.type !== "cdn") return null;
  return (
    <dl className="border-t border-grid-major pt-3 text-sm">
      <div className="flex items-baseline justify-between gap-3"><dt>Hit rate</dt><dd className="num">{hit ? `${Math.round(hit.rate * 100)}%` : "None yet"}</dd></div>
      <dd className="t-caption mt-0.5">{hit ? hitLine(hit) : "No reads reach this box yet."}</dd>
    </dl>
  );
}
