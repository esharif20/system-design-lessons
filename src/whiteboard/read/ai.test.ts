import { describe, expect, it, vi } from "vitest";
import type { CanvasElement } from "../types";
import { aiSuggestions, CACHE_KEY, labelItems, labelReader, withAi, type LabelAnswer } from "./ai";
import { keyOf, shown } from "./candidates";
import { accept, suggest } from "./suggest";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const box = (id: string, text: string, x = 0): CanvasElement[] => [{ id, type: "rectangle", x, y: 0, width: 100, height: 60 } as CanvasElement, { id: `${id}_t`, type: "text", containerId: id, text } as CanvasElement];
const arrow = (id: string, from: string, to: string) => ({ id, type: "arrow", startBinding: { elementId: from }, endBinding: { elementId: to } }) as CanvasElement;

// Users -> Bouncer -> LB -> mystery box -> Postgres, plus a free-standing note and a second Bouncer.
const board = (): CanvasElement[] => [
  ...box("u", "Users"),
  ...box("q", "Bouncer", 200),
  ...box("lb", "Load balancer", 400),
  ...box("m", "Brain", 600),
  ...box("db", "Postgres", 800),
  ...box("n", "Peak is 9pm", 0),
  ...box("q2", "bouncer ", 2000),
  arrow("a1", "u", "q"),
  arrow("a2", "q", "lb"),
  arrow("a3", "lb", "m"),
  arrow("a4", "m", "db"),
];
const answers = (...as: LabelAnswer[]) => new Map(as.map((a) => [a.label.trim().toLowerCase(), a]));

describe("labelItems", () => {
  it("holds only the unresolved labels, once each, and the types drawn next to them", () => {
    const { items, boxes } = labelItems(board());
    expect(items).toEqual([
      { label: "Bouncer", near: ["client", "load_balancer"] },
      { label: "Brain", near: ["database", "load_balancer"] },
      { label: "Peak is 9pm", near: [] },
    ]);
    expect(boxes.get("bouncer")).toEqual(["q", "q2"]);
    // Nothing else of the board: no ids, positions or other text.
    expect(JSON.stringify(items)).not.toMatch(/"(id|x|y|elementId)"|Postgres|Users/);
  });
});

describe("aiSuggestions", () => {
  const a = answers(
    { label: "Bouncer", type: "rate_limiter", reason: "A waiting room that admits users at a set rate." },
    { label: "Brain", type: "worker", reason: "Matching runs as background work." },
    { label: "Peak is 9pm", type: "note", reason: "A note about load." },
  );

  it("offers a card per box, none for a note, and replaces only the rules' fallback guess", () => {
    const rules = suggest(board());
    // The rules read "Brain" and "Bouncer" as services on the path.
    expect(rules.filter((r) => r.kind === "node" && ["q", "m"].includes(r.elementId)).map((r) => r.kind === "node" && r.type)).toEqual(["app_server", "app_server"]);
    const ai = aiSuggestions(board(), a, rules);
    expect(ai.map((s) => s.kind === "node" && [s.elementId, s.type, s.source])).toEqual([["q", "rate_limiter", "ai"], ["q2", "rate_limiter", "ai"], ["m", "worker", "ai"]]);
    const merged = withAi(rules, ai);
    expect(merged.filter((s) => s.kind === "node" && s.elementId === "m").map((s) => s.kind === "node" && s.type)).toEqual(["worker"]);
    // A box the rules place by its own name keeps the rules' card.
    expect(aiSuggestions(board(), answers({ label: "Users", type: "worker", reason: "x" }), rules)).toEqual([]);
  });

  it("changes nothing until the learner taps, and waits for the run in an interview", () => {
    const els = board();
    const before = JSON.stringify(els);
    const cards = withAi(suggest(els), aiSuggestions(els, a, suggest(els)));
    expect(JSON.stringify(els)).toBe(before);
    expect(shown(cards, new Set(), { interview: true, ran: false })).toEqual([]);
    const tapped = accept(els, cards.filter((c) => c.kind === "node" && c.elementId === "m"));
    expect(tapped.find((e) => e.id === "m")!.customData?.sdm).toMatchObject({ type: "worker", profile: "generic", label: "Brain" });
    expect(tapped.find((e) => e.id === "q")!.customData).toBeUndefined();
  });
});

describe("labelReader", () => {
  const reply = { answers: [{ label: "Bouncer", type: "rate_limiter", reason: "A waiting room." }, { label: "Brain", type: "worker", reason: "Background work." }] };

  it("asks once per label, caches in memory and local storage, and re-asks nothing", async () => {
    const store = memory();
    const post = vi.fn(async () => reply);
    const r = labelReader(post, store);
    const got = await r.read(board());
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([{ items: labelItems(board()).items }]);
    expect(got.get("brain")?.type).toBe("worker");
    await r.read(board()); // "Peak is 9pm" went unanswered: not asked again on this page
    expect(post).toHaveBeenCalledTimes(1);
    // A reload reads the cache: only a new label is sent.
    const post2 = vi.fn(async () => ({ answers: [] }));
    const r2 = labelReader(post2, store);
    await r2.read([...board(), ...box("z", "Ledger", 3000)]);
    expect(post2.mock.calls[0]).toEqual([{ items: [{ label: "Peak is 9pm", near: [] }, { label: "Ledger", near: [] }] }]);
    expect(JSON.parse(store.getItem(CACHE_KEY)!)).toHaveProperty("bouncer");
  });

  it("falls back silently to the rules on a refusal, a failure or a reply outside the schema", async () => {
    for (const post of [vi.fn(async () => null), vi.fn(async () => Promise.reject(new Error("offline"))), vi.fn(async () => ({ answers: [{ label: "Brain", type: "mainframe", reason: "x" }] }))]) {
      const r = labelReader(post, memory());
      const got = await r.read(board());
      expect(got.size).toBe(0);
      expect(r.off).toBe(true);
      await r.read([...board(), ...box("z", "Ledger", 3000)]);
      expect(post).toHaveBeenCalledTimes(1);
      expect(aiSuggestions(board(), got, suggest(board()))).toEqual([]);
    }
  });

  it("does not ask again about a label whose answer is still on its way", async () => {
    let answer!: (v: unknown) => void;
    const post = vi.fn(() => new Promise((res) => (answer = res)));
    const r = labelReader(post, memory());
    const first = r.read(board());
    const second = r.read(board()); // the learner moved a box while the first call ran
    answer(reply);
    expect(post).toHaveBeenCalledTimes(1);
    expect((await second).get("brain")?.type).toBe("worker");
    expect((await first).get("brain")?.type).toBe("worker");
  });

  it("ignores a corrupt cache", async () => {
    const store = memory();
    store.setItem(CACHE_KEY, "{not json");
    expect(labelReader(async () => reply, store).answers.size).toBe(0);
    store.setItem(CACHE_KEY, JSON.stringify({ brain: { label: "Brain", type: "mainframe", reason: "x" } }));
    expect(labelReader(async () => reply, store).answers.size).toBe(0);
  });
});

describe("withAi", () => {
  it("brings the rules' guess back once the AI card is rejected", () => {
    const rules = suggest(board());
    const ai = aiSuggestions(board(), answers({ label: "Brain", type: "database", reason: "x" }), rules);
    const types = (r: ReadonlySet<string>) => withAi(rules, ai, r).filter((s) => s.kind === "node" && s.elementId === "m").map((s) => s.kind === "node" && s.type);
    expect(types(new Set())).toEqual(["database"]);
    expect(types(new Set([keyOf(ai[0])]))).toEqual(["app_server"]);
  });
});
