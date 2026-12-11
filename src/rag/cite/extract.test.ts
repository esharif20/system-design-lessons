import { describe, expect, it } from "vitest";
import type { Problem } from "@/src/contracts";
import { extractClaims, lessonClaims, parseRefLine, type ChapterContent, problemClaims } from "./extract";

const lessonMd = `# Chapter

## Section 1: Load

### Step 3.3: The load

**Scene.** Boxes.

**Text.** Reads outnumber posts.

**Key idea.** Know the ratio.

**Book example.** About 4.6k posts a second.

**Ref.** DDIA 1e, ch. 1, Describing Load.

### Step 2.5: Why bother

**Text.** Bugs cost money.

**Ref.** DDIA 1e, ch. 1, How Important Is Reliability?

---
`;

const content: ChapterContent = {
  book: "ddia-1e",
  chapter: 1,
  dir: "content/ddia-1e/ch01",
  lessonMd,
  terms: [{ term: "Fan-out", definitionMd: "Requests to other services per request.", ref: { book: "ddia-1e", chapter: 1, page: 29, section: "Describing Load" } }],
  scenarios: [
    {
      id: "home-timeline",
      concepts: [{ term: "load parameters", ref: { book: "ddia-1e", chapter: 1, page: 29, section: "Describing Load" } }],
      referenceSolutions: [
        { id: "write", title: "Fan-out on write", whyMd: "Cheap reads. In this scenario's model the cache is 50% busy.", refs: [{ book: "ddia-1e", chapter: 1, page: 31, section: "Describing Load" }] },
        { id: "none", title: "No refs", whyMd: "x", refs: [] },
        { id: "own", title: "Our extension", whyMd: "Beyond the book.", refs: [{ book: "ddia-1e", chapter: 1, page: 32, section: "Describing Performance" }], ours: true },
      ],
    },
  ],
  diagrams: { "load-parameters": { caption: "c", operations: [{ name: "timeline reads", perSecond: 300000 }], fanout: { averageFollowers: 75 } }, percentiles: { unit: "ms", responseTimesMs: [1, 2, 3] }, sample: { ours: true, p50: 90, p99: 400 } },
  scenes: [{ file: "content/ddia-1e/ch01/scenes/fanout.ts", scene: { id: "fanout", steps: [{ id: "load", lesson: "3.3", title: "Two operations", body: ["Readers open timelines {reads} times a second.", "In this model the store is {util} busy."], callout: { text: "Reads win." } }] } }],
};

describe("parseRefLine", () => {
  it("reads the section, keeping a question mark", () => {
    expect(parseRefLine("**Ref.** DDIA 1e, ch. 1, Describing Load.")).toBe("Describing Load");
    expect(parseRefLine("**Ref.** DDIA 1e, ch. 1, How Important Is Reliability?")).toBe("How Important Is Reliability?");
    expect(parseRefLine("**Ref.** somewhere")).toBeUndefined();
  });
});

describe("extractClaims", () => {
  const claims = extractClaims(content);
  const byId = new Map(claims.map((c) => [c.id, c]));

  it("takes each lesson step's text, key idea and book example under its Ref section, not the scene", () => {
    expect(byId.get("lesson:3.3")).toMatchObject({ file: "content/ddia-1e/ch01/lesson.md", step: "3.3", kind: "text", ref: { section: "Describing Load" } });
    expect(byId.get("lesson:3.3")!.text).toBe("The load\nReads outnumber posts.\nKnow the ratio.\nAbout 4.6k posts a second.");
    expect(byId.get("lesson:2.5")!.ref).toEqual({ section: "How Important Is Reliability?" });
  });

  it("takes terms, scenario concepts and solutions with refs, skipping solutions without refs", () => {
    expect(byId.get("term:fan-out")).toMatchObject({ ref: { section: "Describing Load", page: 29 } });
    expect(byId.get("scenario:home-timeline:concept:load-parameters")).toMatchObject({ ref: { section: "Describing Load", page: 29 } });
    expect(byId.get("scenario:home-timeline:solution:write")).toMatchObject({ ref: { section: "Describing Load", page: 31 } });
    expect(byId.has("scenario:home-timeline:solution:none")).toBe(false);
  });

  it("marks content flagged as our own", () => {
    expect(byId.get("scenario:home-timeline:solution:own")!.ours).toBe(true);
    expect(byId.get("scenario:home-timeline:solution:write")!.ours).toBeUndefined();
    // Sentences that say they describe our model are split off as ours; the book's half is still judged.
    expect(byId.get("scenario:home-timeline:solution:write")!.text).toBe("Fan-out on write: Cheap reads.");
    expect(byId.get("scenario:home-timeline:solution:write:model")).toMatchObject({ ours: true, text: "In this scenario's model the cache is 50% busy.", ref: { section: "Describing Load" } });
    expect(byId.get("scene:fanout:load")!.text).not.toContain("In this model");
    expect(byId.get("scene:fanout:load:model")).toMatchObject({ ours: true, text: "In this model the store is N busy.", step: "3.3" });
    expect(byId.get("diagram:sample")).toMatchObject({ ours: true, text: 'Figures in the "sample" diagram: p50 90; p99 400' });
  });

  it("checks scene words under their lesson step's section, with placeholders blanked", () => {
    expect(byId.get("scene:fanout:load")).toMatchObject({ step: "3.3", ref: { section: "Describing Load" } });
    expect(byId.get("scene:fanout:load")!.text).toBe("Two operations\nReaders open timelines N times a second.\nReads win.");
  });

  it("takes a diagram's scalar figures and skips number series", () => {
    expect(byId.get("diagram:load-parameters")).toMatchObject({ kind: "number", text: 'Figures in the "load-parameters" diagram: operations timeline reads perSecond 300000; fanout averageFollowers 75' });
    expect(byId.has("diagram:percentiles")).toBe(false);
  });
});

describe("chapter 1 content", () => {
  it("gives every lesson step a Ref section", async () => {
    const { readFileSync } = await import("node:fs");
    const steps = lessonClaims({ book: "ddia-1e", chapter: 1, dir: "content/ddia-1e/ch01", lessonMd: readFileSync("content/ddia-1e/ch01/lesson.md", "utf8") });
    expect(steps.length).toBeGreaterThan(20);
    expect(steps.filter((s) => !s.ref?.section).map((s) => s.id)).toEqual([]);
  });
});

describe("loadChapters on the real content", () => {
  it("finds chapter 1's lesson, terms, scenarios, diagrams and scenes, every claim with a file", async () => {
    const { loadChapters } = await import("./load");
    const [ch1] = await loadChapters(process.cwd(), "ddia-1e", [1]);
    expect(ch1.chapter).toBe(1);
    expect(ch1.scenarios!.map((s) => s.folder).sort()).toEqual(["home-timeline", "llm-latency-budget"]);
    expect(ch1.scenes!.map((s) => s.scene.id)).toContain("fanout");
    const claims = extractClaims(ch1);
    expect(new Set(claims.map((c) => c.id)).size).toBe(claims.length);
    const { existsSync } = await import("node:fs");
    expect([...new Set(claims.map((c) => c.file))].filter((f) => !existsSync(f))).toEqual([]);
    expect(claims.filter((c) => c.id.startsWith("scene:")).length).toBeGreaterThan(10);
    expect(claims.some((c) => c.id === "diagram:load-parameters")).toBe(true);
    // Flagged as our own in content (sample data; AI-native reasoning beyond the book).
    expect(claims.filter((c) => c.ours).map((c) => c.id).sort()).toEqual([
      "diagram:percentiles",
      "explain:datasystems:queue",
      "explain:datasystems:worker",
      "explain:growth:app",
      "explain:growth:db",
      "explain:maintainability:db",
      "explain:maintainability:o-cache",
      "explain:maintainability:o-queue",
      "explain:scaling:api3",
      "explain:scaling:blobq",
      "explain:scaling:blobs",
      "explain:scaling:blobw",
      "explain:scaling:db",
      "explain:scaling:router",
      "explain:scaling:shard1",
      "scenario:ddia-1e.1.home-timeline:solution:fanout-on-read:model",
      "scenario:ddia-1e.1.home-timeline:solution:hybrid:model",
      "scenario:ddia-1e.1.llm-latency-budget:solution:sequential",
      "scenario:ddia-1e.1.llm-latency-budget:solution:stream-and-shrink",
      "scene:fanout:celebrity:model",
      "scene:fanout:compare:model",
      "scene:fanout:hybrid:model",
      "scene:fanout:read:model",
      "scene:fanout:write:model",
      "scene:growth:parameters:model",
      "scene:growth:question:model",
      "scene:latency:amplify:model",
      "scene:latency:parts:model",
      "scene:latency:percentiles:model",
      "scene:latency:queue:model",
      "scene:latency:slo:model",
      "scene:latency:spread:model",
      "scene:latency:tail:model",
      "scene:latency:throughput:model",
      "scene:maintainability:evolve:model",
      "scene:maintainability:simplicity:model",
      "scene:reliability:cascade:model",
      "scene:reliability:chaos:model",
      "scene:reliability:disks:model",
      "scene:reliability:failure:model",
      "scene:reliability:fault:model",
      "scene:scaling:overload:model",
      "scene:scaling:upout:model",
      "whatif:datasystems:page:change",
      "whatif:datasystems:page:load",
      "whatif:reliability:cascade:breaker",
      "whatif:reliability:cascade:timeout",
      "whatif:reliability:disks:mttf10",
      "whatif:reliability:failure:two",
      "whatif:reliability:rollback:canary",
      "whatif:scaling:overload:out",
      "whatif:scaling:upout:cross",
    ]);
  });
});

describe("hover explanations", () => {
  const ref = { book: "ddia-1e", chapter: 1, section: "Describing Load" };
  const claims = extractClaims({
    book: "ddia-1e",
    chapter: 1,
    dir: "content/ddia-1e/ch01",
    scenes: [{ file: "f.ts", scene: { id: "s", steps: [], entities: [{ id: "db", explain: { line: "Where data is kept", why: ["Reads end here.", "In this model it is the bottleneck."], ref } }, { id: "queue", explain: { line: "A waiting line", why: ["Jobs wait here."], ours: true } }, { id: "bare" }] } }],
  });

  it("claims each block's line and why under its own ref, with model sentences as ours", () => {
    expect(claims.map((c) => [c.id, c.text, c.ref?.section, c.ours ?? false])).toEqual([
      ["explain:s:db", "Where data is kept. Reads end here.", "Describing Load", false],
      ["explain:s:db:model", "In this model it is the bottleneck.", "Describing Load", true],
      ["explain:s:queue", "A waiting line. Jobs wait here.", undefined, true],
    ]);
  });
});

describe("problem claims", () => {
  const ref = (section: string, chapter = 1) => ({ book: "ddia-1e", chapter, page: 29, section });
  const problem = {
    id: "p",
    briefMd: "A shop takes orders.",
    refs: [ref("Describing Load")],
    approaches: [
      {
        id: "cache",
        tradeoffsMd: "A cache absorbs reads. In this model it costs %{cost}.",
        refs: [],
        probes: [{ id: "cold", lessonMd: "A cold cache hits the database.", ref: ref("Reliability") }, { id: "spike", lessonMd: "A spike queues." }],
        feedback: [{ md: "Your p99 is %{p99}." }],
      },
    ],
    wrong: [{ id: "bigger", whyMd: "One machine runs out.", refs: [ref("Messaging Systems", 11)] }],
  } as unknown as Problem;
  const byId = new Map(problemClaims(problem, "content/problems/caching/p.json", "ddia-1e").map((c) => [c.id, c]));

  it("cites the line's own ref, else the problem's", () => {
    expect(byId.get("problem:p:approach:cache")).toMatchObject({ ref: { section: "Describing Load" }, text: "A cache absorbs reads." });
    expect(byId.get("problem:p:probe:cache:cold")).toMatchObject({ ref: { section: "Reliability" } });
    expect(byId.get("problem:p:wrong:bigger")).toMatchObject({ chapter: 11, ref: { section: "Messaging Systems" } });
  });

  // A brief sets a made-up exercise, as a scenario brief does, and scenario briefs are not claims.
  it("reports the brief as ours, filed under the problem's chapter", () => {
    expect(byId.get("problem:p:brief")).toMatchObject({ chapter: 1, ours: true });
    expect(byId.get("problem:p:brief")!.ref).toBeUndefined();
  });

  it("reports lines with no ref, and sentences about our model, as ours", () => {
    expect(byId.get("problem:p:probe:cache:spike")).toMatchObject({ ours: true, chapter: 1 });
    expect(byId.get("problem:p:feedback:cache:1")).toMatchObject({ ours: true, text: "Your p99 is N." });
    expect(byId.get("problem:p:approach:cache:model")).toMatchObject({ ours: true, text: "In this model it costs N." });
  });

  it("is loaded with its chapter", async () => {
    const { loadClaims } = await import("./load");
    const claims = await loadClaims(process.cwd(), "ddia-1e", [11]);
    expect(claims.length).toBeGreaterThan(0);
    expect(claims.every((c) => c.chapter === 11 && c.id.startsWith("problem:"))).toBe(true);
  });
});

describe("what if and predict (GH-73, GH-74)", () => {
  const ref = { book: "ddia-1e", chapter: 1, section: "Describing Load" };
  const claims = extractClaims({
    book: "ddia-1e", chapter: 1, dir: "content/ddia-1e/ch01",
    scenes: [{ file: "f.ts", scene: { id: "s", steps: [{
      id: "w", lesson: "3.4",
      whatIf: { options: [{ id: "read", label: "Fan-out on read", note: "Each read merges {n} timelines.", ref }, { id: "down", label: "Cache down", note: "Reads fall back.", ours: true }] },
      predict: { question: "Which gets busier?", options: [{ id: "a", label: "The cache" }, { id: "b", label: "The store" }], answer: "a", why: "Each post is copied {n} times.", ref },
    }] } }],
  });
  it("claims each option under its ref or as ours, and the predict question, answer and why under its ref", () => {
    expect(claims.filter((c) => !c.id.startsWith("scene:")).map((c) => [c.id, c.text, c.ref?.section, c.ours ?? false])).toEqual([
      ["whatif:s:w:read", "Fan-out on read.\nEach read merges N timelines.", "Describing Load", false],
      ["whatif:s:w:down", "Cache down.\nReads fall back.", undefined, true],
      ["predict:s:w", "Which gets busier?\nThe cache\nEach post is copied N times.", "Describing Load", false],
    ]);
  });
});

describe("lesson text with our own model sentences", () => {
  it("reports 'In this model' sentences as ours and judges the rest under the step's section", () => {
    const md = "# C\n\n## Section 1: Load\n\n### Step 1.1: A step\n\n**Text.** Reads outnumber writes. In this model the store is 40% busy.\n\n**Key idea.** Reads win.\n\n**Book example.** Twitter.\n\n**Ref.** DDIA 1e, ch. 1, Describing Load.\n";
    const claims = lessonClaims({ book: "ddia-1e", chapter: 1, dir: "d", lessonMd: md });
    expect(claims.map((c) => [c.id, c.text, c.ref?.section, c.ours ?? false])).toEqual([
      ["lesson:1.1", "A step\nReads outnumber writes.\nReads win.\nTwitter.", "Describing Load", false],
      ["lesson:1.1:model", "In this model the store is 40% busy.", "Describing Load", true],
    ]);
  });
});
