// The words of each rung: the model's instructions, the canned hint used when the model fails or
// leaks twice, and rung 5's reveal, which is content and needs no model call.
import { z } from "zod";
import type { Pattern } from "@/src/contracts";
import type { Ground } from "./ground";
import type { Rung } from "./ladder";

export const RUNG_ASK: Record<Exclude<Rung, 5>, string> = {
  1: "Point to the one metric in the results the learner should look at first, and say why it matters. Do not say what to change.",
  2: "Name the concept or pattern this problem is about and connect it to what the learner's results show. Do not say what to add or change.",
  3: "Ask one pointed question that leads the learner to the cause of the failing check. A question only, no answer.",
  4: "Give one worked partial step: what the results imply about the busiest part and what kind of change would relieve it, without naming any part the design lacks.",
};

export const TUTOR_INSTRUCTIONS = [
  "You are a tutor on a system design practice site. You give one hint at the rung asked for, in one to three short sentences of plain UK English, addressed to the learner as 'you'.",
  "Use only the facts given: the brief, the learner's results and tags. Every number you write must appear in those facts. Never invent a number. Say facts in plain words, never the field names (say 'the database is at 112% of its capacity', not 'bottleneckPct').",
  "Never name a component the learner's design does not have, never list the parts of a reference design, and never give the full answer. The learner should still have to think.",
  "Reply with JSON: { \"hintMd\": string }.",
].join("\n");

export const HintOut = z.object({ hintMd: z.string().min(1).max(600) });

export function hintPrompt(g: Ground, rung: Exclude<Rung, 5>, pattern: Pattern | undefined, previous: string[]): string {
  return [
    `Problem: ${g.problem.title}`,
    `Brief:\n${g.problem.briefMd}`,
    pattern ? `Pattern: ${pattern.title}` : "",
    `The learner's design ${g.matched.kind === "approach" ? `works like the approach "${g.matched.title}"` : g.matched.kind === "wrong" ? `is the known mistake "${g.matched.title}"` : "matches no design we know"}.`,
    `Facts from the learner's run:\n${g.summary.map((s) => `- ${s}`).join("\n")}`,
    g.bottleneck ? `Busiest part: ${g.bottleneck}.` : "",
    previous.length ? `Hints already given (do not repeat them):\n${previous.map((h) => `- ${h}`).join("\n")}` : "",
    `Rung ${rung} of 5. ${RUNG_ASK[rung]}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// Canned hints: written by us, built only from the learner's own results, so they cannot leak.
export function cannedHint(g: Ground, rung: Exclude<Rung, 5>, pattern: Pattern | undefined): string {
  const fails = g.failing[0];
  switch (rung) {
    case 1:
      return fails ? `Start with the check that fails: ${fails}.` : g.kind === "sim" ? "Every check passes. Look at the probes: which of them breaks a check, and on which part?" : "Every check passes. Look at the read counts: which operation touches the most places?";
    case 2:
      return pattern ? `This problem is about ${pattern.title.toLowerCase()}. Which part of that idea do your results point at?` : "Think about which part of the design does the most work per request.";
    case 3:
      return g.bottleneck ? `Every request waits on your ${g.bottleneck}. What would take work off it, or give it more room?` : "Which operation costs the most, and what would make it touch fewer places?";
    case 4: {
      const line = g.feedback.lines.find((l) => l.type === "actionable") ?? g.feedback.lines.find((l) => l.type === "essential");
      return line?.md ?? (g.bottleneck ? `Your ${g.bottleneck} is the part to relieve first.` : "Change one thing that cuts the work of the costliest operation, then run again.");
    }
  }
}

// Rung 5: the reference approach the learner's design is closest to, or the best one, as content.
export function revealHint(g: Ground): { md: string; refs: Ground["best"]["refs"] } {
  const a = (g.matched.kind === "approach" && g.problem.approaches.find((x) => x.id === g.matched.id)) || g.best;
  const parts = a.graph ? [...new Set(a.graph.nodes.filter((n) => n.type !== "client").map((n) => n.label ?? n.type.replace(/_/g, " ")))] : a.model!.stores.map((s) => `${s.kind} store ${s.id}`);
  return { md: `**${a.title}.** ${a.tradeoffsMd}\n\nIts parts: ${parts.join(", ")}.`, refs: a.refs };
}
