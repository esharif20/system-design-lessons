// GH-119: the settings a box has and nobody types. The work decides how many reads a cache answers, and
// a named profile how long one call takes; each is shown with its reason.
import type { GraphNode } from "@/src/contracts/graph";
import { getProfile } from "@/src/sim";
import { profileName } from "./componentMeta";
import { hitLine, serviceLocked, type Hit } from "./work";

const times = (ms: number) => `${ms.toLocaleString("en-GB", { maximumFractionDigits: 3 })} ms`;

function serviceText(node: GraphNode): { value: string; why: string } | null {
  if (!serviceLocked(node)) return null;
  const name = profileName(node.profile);
  if (node.params.serviceMs !== undefined) return { value: times(node.params.serviceMs), why: `What this work takes on ${name}.` };
  const p = getProfile(node.type, node.profile);
  if (p.llm) {
    const tokens = node.params.outputTokens ?? p.llm.outputTokens;
    return { value: times(Math.round(p.llm.ttftMs.typical + (tokens / p.llm.outputTokensPerS.typical) * 1000)), why: `${name}'s usual time for ${tokens.toLocaleString("en-GB")} output tokens.` };
  }
  const [r, w] = [p.readMs.typical, p.writeMs.typical];
  return { value: r === w ? times(r) : `${times(r)} read, ${times(w)} write`, why: `${name}'s usual time.` };
}

export function WorkSettings({ node, hit }: { node: GraphNode; hit?: Hit }) {
  const cacheLike = node.type === "cache" || node.type === "cdn";
  const service = serviceText(node);
  if (!cacheLike && !service) return null;
  return (
    <dl className="grid gap-3 border-t border-grid-major pt-3 text-sm">
      {cacheLike && (
        <div>
          <div className="flex items-baseline justify-between gap-3"><dt>Hit rate</dt><dd className="num">{hit ? `${Math.round(hit.rate * 100)}%` : "None yet"}</dd></div>
          <p className="t-caption mt-0.5">{hit ? hitLine(hit) : "No reads reach this box yet."}</p>
        </div>
      )}
      {service && (
        <div>
          <div className="flex items-baseline justify-between gap-3"><dt>Mean service time</dt><dd className="num text-end">{service.value}</dd></div>
          <p className="t-caption mt-0.5">{service.why}</p>
        </div>
      )}
    </dl>
  );
}
