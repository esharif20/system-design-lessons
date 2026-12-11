// GH-99 on the acceptance corpus, with a mocked label model (never a real one). Three stand-ins: one
// that answers as the learner meant (the most a model could add), one that is always
// wrong (never what was meant), and one that calls everything a note. Held-out drawings join only
// with ACCEPT_HELDOUT=1, as in corpus.test.ts, and only these invariants are checked on them.
import { describe, expect, it } from "vitest";
import { LabelRequest, type LabelReply } from "../read/ai";
import { scene } from "../read/suggest";
import { norm } from "../read/unresolved";
import { evaluate, type LabelModel, type Row } from "./harness";
import { loadCorpus, type Drawing } from "./intent";
import { resolveScenario } from "./scenario";

const drawings = loadCorpus().filter((d) => !d.error && (d.intent.heldOut === false || process.env.ACCEPT_HELDOUT === "1"));
const cache = new Map<string, ReturnType<typeof resolveScenario>>();
const scenarios = (id: string) => cache.get(id) ?? cache.set(id, resolveScenario(id)).get(id)!;

const sent: unknown[] = [];
const mock = (answer: (label: string) => LabelReply["answers"][number]["type"]): LabelModel => (req) => {
  sent.push(req);
  return { answers: req.items.map((i) => ({ label: i.label, type: answer(i.label), reason: "mocked" })) };
};
// What the learner meant by each label, from the drawing's intent; anything else is a note.
function meantOf(d: Drawing) {
  const s = scene(d.elements);
  return new Map(d.intent.nodes.flatMap((n) => [n.elementId, ...(n.copies ?? [])].map((id) => [norm(s.textOf.get(id) ?? ""), n.type] as const)));
}
const oracle = (d: Drawing): LabelModel => mock((l) => meantOf(d).get(norm(l)) ?? "note");
// Always wrong: never what was meant, and never "note".
const contrary = (d: Drawing): LabelModel => mock((l) => (meantOf(d).get(norm(l)) === "database" ? "queue" : "database"));

const plain = new Map<string, Row>(drawings.map((d) => [d.id, evaluate(d, scenarios)]));
const ideal = drawings.map((d) => evaluate(d, scenarios, { labels: oracle(d) }));
const wrong = drawings.map((d) => evaluate(d, scenarios, { labels: contrary(d) }));
const notes = drawings.map((d) => evaluate(d, scenarios, { labels: mock(() => "note") }));

describe("label model on the corpus (GH-99, mocked)", () => {
  it("sends only labels and neighbour types", () => {
    expect(sent.length).toBeGreaterThan(0);
    for (const r of sent) expect(LabelRequest.safeParse(r).success).toBe(true);
  });

  it("a model that answers as meant never loses a verdict, and keeps tier 1", () => {
    const won = ideal.filter((r) => r.verdictMatches && !plain.get(r.id)!.verdictMatches).map((r) => r.id);
    console.log(`\nlabel model (oracle): ${ideal.filter((r) => r.verdictMatches).length}/${ideal.length} verdicts vs ${[...plain.values()].filter((r) => r.verdictMatches).length} rules only; gained ${won.join(", ") || "none"}`);
    for (const r of ideal) {
      if (plain.get(r.id)!.verdictMatches) expect(r.verdictMatches, r.id).toBe(true);
      expect(r.tier1, r.id).toEqual(plain.get(r.id)!.tier1);
    }
  });

  it("a wrong model changes nothing the learner did not tap: same graph and verdict as the rules", () => {
    for (const r of wrong) {
      const p = plain.get(r.id)!;
      expect({ id: r.id, verdict: r.verdictMatches, diff: r.diff, accepted: r.taps.accepted }).toEqual({ id: p.id, verdict: p.verdictMatches, diff: p.diff, accepted: p.taps.accepted });
    }
  });

  it("an all-notes answer is the rules alone", () => {
    for (const r of notes) expect(r).toEqual(plain.get(r.id));
  });
});
