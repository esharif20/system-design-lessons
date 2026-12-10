// The legend lists only the packet kinds the step draws, so a learner never decodes a token that
// isn't on the stage (Neon's depiction review: "Fan-out copy" and "Post" shown with no such packet).
import type { Op, View } from "./types";

export function legendOps(step: Pick<View, "flows"> & { panes?: Pick<View, "flows">[] }, order: Op[]): Op[] {
  const used = new Set([...step.flows, ...(step.panes ?? []).flatMap((p) => p.flows)].filter((f) => f.perSecond > 0).map((f) => f.op));
  return [...order.filter((op) => used.has(op)), ...[...used].filter((op) => !order.includes(op))];
}
