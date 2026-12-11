// Scene "Measuring response time" (DDIA 1e, ch. 1, Describing Performance; lesson.md steps 3.7-3.15).
// Steps hold names of metrics, never numbers. Simulator numbers come from a 20-second run of a client,
// an app and a backend (model.ts percentilesRun). The 100 bars are our example data (diagrams.json),
// shaped like the book's Figure 1-4, which draws the bars but gives no values; the metric keys keep
// the name "book" for that figure. The SLO is the book's own example agreement. The 1-in-100 slow
// share is an example, labelled as one.
import { chanceAtLeastOneSlow, markersOf, PCT_GRAPH, percentile, percentilesRun } from "@/src/explainer/model";
import type { Metrics, SceneBlock, SceneSpec, Series } from "@/src/scene/types";
import diagrams from "../diagrams.json";

const PERF = { book: "ddia-1e", chapter: 1, section: "Describing Performance" };

const pct = diagrams.percentiles;
const SLOW_SHARE = diagrams.fanout.slowShare; // example: 1 backend call in 100 is slow

// Seven example call times in the book's Figure 1-5 range: six finish in 76 to 143 ms, one takes 487 ms.
const CALL_MS = [76, 90, 143, 105, 82, 120, 487];

const runs = () => ({ normal: percentilesRun(false), slow: percentilesRun(true) });
let cached: ReturnType<typeof runs> | undefined;
const once = () => (cached ??= runs());

export function latencyMetrics(calls: number): Metrics {
  const { normal, slow } = once();
  const a = markersOf(normal), b = markersOf(slow);
  const svc = (id: string) => PCT_GRAPH.nodes.find((n) => n.id === id)!.params.serviceMs;
  const util = (r: typeof normal, id: string) => r.nodes.find((n) => n.id === id)!.utilisation;
  return {
    "run.rps": normal.ops.read.throughputRps,
    "run.mean": a.meanMs, "run.p50": a.p50Ms, "run.p95": a.p95Ms, "run.p99": a.p99Ms,
    "run.util": util(normal, "backend"),
    "slow.p50": b.p50Ms, "slow.p95": b.p95Ms, "slow.p99": b.p99Ms,
    "slow.util": util(slow, "backend"),
    "svc.app": svc("app"), "svc.backend": svc("backend"), "spell.backend": svc("backend") * 4, /* the slow spell is four times slower */ "svc.total": svc("app") + svc("backend"),
    "book.n": pct.responseTimesMs.length, "book.max": Math.max(...pct.responseTimesMs),
    "book.mean": pct.mean, "book.p50": pct.p50, "book.p95": pct.p95, "book.p99": pct.p99,
    // The book's example agreement (DDIA 1e, ch. 1, Describing Performance).
    "slo.p50": 200, "slo.p99": 1000,
    calls, "calls.more": calls - CALL_MS.length,
    "calls.over": calls > CALL_MS.length ? 1 : 0,
    ...Object.fromEntries(CALL_MS.map((_, i) => [`call.${i + 1}`, calls > i ? 1 : 0])),
    "slow.share": SLOW_SHARE, chance: chanceAtLeastOneSlow(SLOW_SHARE, calls),
  };
}

// The SLO step's slider (ours): a slow spell turns n of the 100 example requests into 1.5 s ones,
// at fixed scattered places, for n = 0 to 5. One is enough to push p99 past a 1 s target.
export const SPIKE_MS = 1500;
const SPIKE_AT = [7, 23, 41, 66, 88];
export const spiked = (n: number): number[] => pct.responseTimesMs.map((v, i) => (SPIKE_AT.slice(0, n).includes(i) ? SPIKE_MS : v));
export function spikeMetrics(v: number): Metrics {
  const n = Math.max(0, Math.min(SPIKE_AT.length, Math.round(v)));
  const s = spiked(n), p99 = percentile(s, 99);
  return { "spike.n": n, "spike.share": n / s.length, "spike.p50": percentile(s, 50), "spike.p99": p99, "spike.pass": p99 <= 1000 ? 1 : 0, "spike.p99util": p99 / 1000, "spike.ms": SPIKE_MS };
}

export function latencySeries(): Series {
  const { normal, slow } = once();
  return {
    book: pct.responseTimesMs,
    ...Object.fromEntries(SPIKE_AT.map((_, k) => k + 1).concat(0).map((n) => [`book.spike.${n}`, spiked(n)])),
    run: normal.ops.read.histogram.counts, "run.edges": normal.ops.read.histogram.binEdgesMs,
    slow: slow.ops.read.histogram.counts, "slow.edges": slow.ops.read.histogram.binEdgesMs,
  };
}

const chain = { req: "active", call: "active" } as const;
const flow = [{ link: "req", op: "read", rate: "run.rps" }, { link: "call", op: "read", rate: "run.rps" }] as const;

export const latency: SceneSpec = {
  id: "latency",
  title: "Measuring response time",
  entities: [
    { id: "client", kind: "client", scale: 1.25, at: [-0.4, 2.75], label: "Client", priority: 3,
      explain: { line: "The program or person waiting for a reply", why: ["It sends a request and times how long the answer takes.", "That wait, the response time, is what the user actually feels."], ref: PERF } },
    { id: "app", kind: "app_server", at: [5.8, 3], label: "App", priority: 3,
      explain: { line: "The server that receives requests and calls others", why: ["It does a little work itself, then asks the services behind it.", "It cannot reply until the answers it needs have come back."], ref: PERF } },
    { id: "bqueue", kind: "queue", scale: 0.78, at: [9.8, 3.3], label: "Request queue", priority: 3,
      explain: { line: "The line where requests wait for the backend", why: ["When the backend is busy, new requests wait their turn here.", "That waiting adds to the time the client sees."], ref: PERF } },
    { id: "backend", kind: "database", at: [11.4, 3], label: "Backend", priority: 3,
      explain: { line: "The service behind the app that does heavier work", why: ["The app calls it and waits for its answer.", "If it slows down, everyone waiting on it slows too."], ref: PERF } },
    { id: "backendq", kind: "database", at: [15.4, 3], label: "Backend", priority: 3,
      explain: { line: "The service that works through the queued requests", why: ["It takes requests from the queue and sends answers back.", "If it stalls, the requests behind the slow ones are held up."], ref: PERF } },
    { id: "backends", kind: "database", at: [12.8, 3], label: "Backend services", shards: 8, priority: 3,
      explain: { line: "Several services that one request calls at once", why: ["Each holds part of what the reply needs.", "The reply waits for the slowest, so one straggler delays everything."], ref: PERF } },
    // Step 3.7's batch job: records in, records out, and nobody waiting on any one of them.
    { id: "input", kind: "table", rows: 6, at: [-0.4, -9], label: "Input records", priority: 3,
      explain: { line: "The pile of data a batch job reads", why: ["A batch job processes a large set of records in one run.", "No person is waiting on any single record."], ref: PERF } },
    { id: "batch", kind: "app_server", at: [5.8, -9], label: "Batch job", priority: 3,
      explain: { line: "A program that processes many records in one go", why: ["It reads every input record and produces results.", "What matters is throughput, meaning how much it finishes per second."], ref: PERF } },
    { id: "output", kind: "table", rows: 6, at: [11.4, -9], label: "Output records", priority: 3,
      explain: { line: "The results the batch job writes out", why: ["Finished records land here as the job works.", "Counting them over time shows how fast the job is going."], ref: PERF } },
  ],
  links: [
    { id: "req", from: "client", to: "app", ops: ["read"], offset: -0.35 },
    { id: "rep-c", from: "app", to: "client", ops: ["reply"], offset: 0.35 },
    { id: "call", from: "app", to: "backend", ops: ["read"], offset: -0.35 },
    { id: "rep-b", from: "backend", to: "app", ops: ["reply"], offset: 0.35 },
    { id: "rep-q", from: "backendq", to: "app", ops: ["reply"], offset: 0.7 },
    { id: "app-q", from: "app", to: "bqueue", ops: ["read"] },
    { id: "q-back", from: "bqueue", to: "backendq", ops: ["read"] },
    { id: "calls", from: "app", to: "backends", ops: ["read"], offset: -0.35 },
    { id: "slow-rep", from: "backends", to: "app", ops: ["reply"], offset: 0.35 },
    { id: "b-in", from: "input", to: "batch", ops: ["read"] },
    { id: "b-out", from: "batch", to: "output", ops: ["write"] },
  ],
  legend: ["read", "write", "fanout", "reply"],
  steps: [
    {
      id: "throughput",
      lesson: "3.7",
      name: "Throughput or response time",
      title: "Two ways to say fast",
      tag: "setup",
      show: ["client", "app", "backend"],
      // Two panes, two measures: the batch job is timed by records out per second, the online
      // request by how long its one client waits for the reply.
      panes: [
        {
          label: "Batch job: throughput",
          show: ["input", "batch", "output"],
          links: { "b-in": "active", "b-out": "active" },
          flows: [{ link: "b-in", op: "read", rate: "run.rps" }, { link: "b-out", op: "write", rate: "run.rps" }],
          util: {},
          tags: { output: "records/s" },
        },
        {
          label: "Online request: response time",
          show: ["client", "app", "backend"],
          links: { ...chain, "rep-c": "active", "rep-b": "active" },
          flows: [...flow, { link: "rep-b", op: "reply", rate: "run.rps" }, { link: "rep-c", op: "reply", rate: "run.rps" }],
          util: {},
          tags: { client: "waits {run.mean|ms}" },
        },
      ],
      links: { ...chain, "rep-c": "active", "rep-b": "active" },
      flows: [...flow, { link: "rep-b", op: "reply", rate: "run.rps" }, { link: "rep-c", op: "reply", rate: "run.rps" }],
      util: {},
      chips: [
        { id: "rps", label: "Throughput, requests/s", metric: "run.rps", format: "int" },
        { id: "mean", label: "Mean response time", metric: "run.mean", format: "ms" },
      ],
      camera: { focus: ["client", "app", "backend"] },
      body: [
        "With load described, ask what growth does to performance.",
        "In the batch job view the measure is **throughput**: how many records it finishes each second.",
        "In the online request view it is **response time**: how long one client waits for its reply.",
        "In this model your app handles about {run.rps} requests a second, and a client waits {run.mean|ms} on average.",
      ],
      callout: { kind: "key", text: "Pick the measure that matches the job." },
      changed: [{ sign: "+", text: "A batch job beside your app's request path" }],
    },
    {
      id: "parts",
      lesson: "3.8",
      name: "What the wait is made of",
      title: "Your wait is more than the work",
      tag: "insight",
      show: ["client", "app", "bqueue", "backendq"],
      links: { req: "active", "rep-c": "active", "app-q": "active", "q-back": "active", "rep-q": "active" },
      flows: [
        { link: "req", op: "read", rate: "run.rps" },
        { link: "app-q", op: "read", rate: "run.rps" },
        { link: "q-back", op: "read", rate: "run.rps" },
        { link: "rep-q", op: "reply", rate: "run.rps" },
        { link: "rep-c", op: "reply", rate: "run.rps" },
      ],
      util: { backendq: "run.util" },
      queueFill: { bqueue: 3 },
      tags: { app: "{svc.app} ms work", bqueue: "queue wait", backendq: "{svc.backend} ms work" },
      linkTags: { "rep-c": "p99 {run.p99|ms}" },
      chips: [
        { id: "svc", label: "Service time, average", metric: "svc.total", format: "ms" },
        { id: "p99", label: "Slowest 1% wait at least", metric: "run.p99", format: "ms" },
      ],
      timeline: {
        title: "One request's time (widths of network and queue waits are an illustration)",
        rows: [
          {
            label: "What the client waits",
            segs: [
              { text: "net", value: 25, tone: "net" }, { text: "wait", value: 25, tone: "wait" },
              { text: "app", value: "svc.app", tone: "work" }, { text: "wait", value: 25, tone: "wait" },
              { text: "backend {svc.backend} ms", value: "svc.backend", tone: "work" }, { text: "net", value: 25, tone: "net" },
            ],
          },
          { label: "Service time, {svc.total} ms", segs: [{ text: "app", value: "svc.app", tone: "work" }, { text: "backend", value: "svc.backend", tone: "work" }] },
          { label: "Slowest 1%", segs: [{ text: "{run.p99} ms or more", value: "run.p99", tone: "slow" }] },
        ],
      },
      camera: { focus: ["client", "app", "bqueue", "backendq"], phoneFocus: ["app", "bqueue", "backendq"] },
      body: [
        "In this model the app and backend spend {svc.total|ms} working on a request on average: that is the **service time**.",
        "In this model the slowest 1% still wait {run.p99|ms} or more; at this light load that is slower service, not queueing.",
        "Time spent waiting to be handled is, strictly, **latency**, so it is not another word for response time.",
        "Why does one request take so much longer than another?",
      ],
      callout: { kind: "key", text: "Response time is service time plus queueing plus the network." },
      changed: [{ sign: "~", text: "Each box shows its own work time" }],
    },
    {
      id: "spread",
      note: "The bars and their percentiles are our example requests.",
      lesson: "3.9",
      name: "A spread, not a number",
      title: "The same request, many different times",
      tag: "problem",
      show: [], links: {}, flows: [], util: {},
      chart: { kind: "bars", series: "book", axis: "response time, ms", markers: [{ label: "mean", metric: "book.mean" }], highlightAbove: "book.p95" },
      chips: [
        { id: "n", label: "Requests (example, shaped like Figure 1-4)", metric: "book.n", format: "int" },
        { id: "mean", label: "Mean", metric: "book.mean", format: "ms" },
        { id: "max", label: "Slowest", metric: "book.max", format: "ms", level: "warn" },
      ],
      camera: { focus: [] },
      body: [
        "In this model {book.n} requests appear as bars in arrival order, shaped like the book's Figure 1-4, which gives no values.",
        "In this model most finish in about a tenth of a second, but the slowest takes {book.max|ms}.",
        "Some slow requests do more work; others are just unlucky.",
        "With a spread like this, which single number describes a typical wait?",
      ],
      callout: { kind: "key", text: "Response time is a distribution, so measure it as one." },
      predict: {
        question: "You want one number for how long a typical user waits. Which is better?",
        options: [{ id: "mean", label: "The mean (average)" }, { id: "median", label: "The median (p50)" }],
        answer: "median",
        why: "Half the requests are faster than the median and half are slower, so it says what a typical user sees. The mean does not tell you how many users actually waited that long.",
        ref: PERF,
      },
      changed: [{ sign: "+", text: "One bar per request (example data)" }],
    },
    {
      id: "percentiles",
      note: "The bars and their percentiles are our example requests.",
      lesson: "3.10",
      name: "Sort, then read percentiles",
      title: "Sort the times and read off percentiles",
      tag: "solution",
      show: [], links: {}, flows: [], util: {},
      chart: {
        kind: "bars", series: "book", sorted: true, axis: "response time, ms",
        markers: [{ label: "p50", metric: "book.p50" }, { label: "p95", metric: "book.p95" }, { label: "p99", metric: "book.p99" }, { label: "mean", metric: "book.mean" }],
      },
      chips: [
        { id: "p50", label: "Median, p50", metric: "book.p50", format: "ms" },
        { id: "p95", label: "p95", metric: "book.p95", format: "ms" },
        { id: "p99", label: "p99", metric: "book.p99", format: "ms", level: "warn" },
        { id: "mean", label: "Mean", metric: "book.mean", format: "ms" },
      ],
      camera: { focus: [] },
      body: [
        "In this model half the requests finish within {book.p50|ms}: that is the **median**.",
        "In this model only one in twenty is slower than {book.p95|ms}, the p95 line.",
        "In this model the mean is {book.mean|ms}, but it cannot tell you how many users waited that long.",
        "So who is in that slow tail?",
      ],
      callout: { kind: "key", text: "Report the median and high **percentiles**, not the mean." },
      changed: [{ sign: "~", text: "Bars sorted, with p50, p95 and p99 lines" }],
    },
    {
      id: "tail",
      lesson: "3.11",
      name: "Why the tail matters",
      title: "Your slowest requests belong to real people",
      tag: "insight",
      show: [], links: {}, flows: [], util: {},
      chart: {
        kind: "histogram", series: "run", axis: "response time, ms (simulated)",
        markers: [{ label: "p50", metric: "run.p50" }, { label: "p95", metric: "run.p95" }, { label: "p99", metric: "run.p99" }],
      },
      chips: [
        { id: "p50", label: "Median", metric: "run.p50", format: "ms" },
        { id: "p99", label: "p99", metric: "run.p99", format: "ms", level: "warn" },
      ],
      camera: { focus: [] },
      body: [
        "In this model the simulated service from the first step is counted into a histogram; the thin tail on the right is the slowest 1%.",
        "Those slow requests often come from your most valuable users, whose accounts hold the most data.",
        "Shrinking the tail pays up to a point; past it, each further gain costs more than it returns.",
        "So how do you turn this into a promise?",
      ],
      callout: { kind: "good", text: "**Tail latencies** shape the experience of the users who matter most." },
      changed: [{ sign: "+", text: "A histogram of a simulated run" }],
    },
    {
      id: "slo",
      note: "The agreement's targets are the book's; the bars, their percentiles and the slow spell are our example.",
      lesson: "3.12",
      name: "Promises in numbers",
      title: "Turn percentiles into a promise",
      tag: "solution",
      show: [], links: {}, flows: [], util: {},
      chart: {
        kind: "bars", series: "book.spike.{spike.n}", sorted: true, axis: "response time, ms",
        markers: [{ label: "p50", metric: "spike.p50" }, { label: "p99", metric: "spike.p99" }],
        limits: [{ label: "target p50", metric: "slo.p50" }, { label: "target p99", metric: "slo.p99" }],
        highlightAbove: "slo.p99",
      },
      chips: [
        { id: "p50", label: "Median (target 200 ms)", metric: "spike.p50", format: "ms" },
        { id: "p99", label: "p99 (target 1.0 s)", metric: "spike.p99", format: "ms", levelFrom: "spike.p99util" },
        { id: "status", label: "Promise", metric: "spike.pass", format: "pass", levelFrom: "spike.p99util" },
      ],
      control: { id: "spike", label: "Requests caught in a 1.5 s slow spell, % (example)", min: 0, max: 5, scale: "linear", input: "spike", unit: "percent", start: 0 },
      camera: { focus: [] },
      body: [
        "Write the promise down, for example: a median under {slo.p50|ms} and a p99 under {slo.p99|ms}.",
        "In this model, drag in a slow spell: at {spike.n}% of requests the median is {spike.p50|ms} and p99 {spike.p99|ms}; one in a hundred breaks the promise.",
        "The target is a **service level objective**; written into a contract with refunds, it is a **service level agreement**.",
        "But what pushes p99 past its line in the first place?",
      ],
      callout: { kind: "key", text: "A percentile target defines when a service counts as working." },
      changed: [{ sign: "+", text: "Dashed target lines, a slow-spell slider and a PASS or BREACH readout" }],
    },
    {
      id: "queue",
      lesson: "3.13",
      name: "Queues create the tail",
      title: "One slow spell, and everyone behind it waits",
      tag: "problem",
      show: [], links: {}, flows: [], util: {},
      chart: {
        kind: "histogram", series: "slow", axis: "response time, ms (simulated)",
        markers: [{ label: "p50", metric: "slow.p50" }, { label: "p95", metric: "slow.p95" }, { label: "p99", metric: "slow.p99" }],
        limits: [{ label: "normal p99", metric: "run.p99" }],
        highlightAbove: "slow.p99",
      },
      chips: [
        { id: "p50", label: "Median", metric: "slow.p50", format: "ms" },
        { id: "p99", label: "p99", metric: "slow.p99", format: "ms", level: "bad" },
        { id: "p99-before", label: "p99 without the slow spell", metric: "run.p99", format: "ms" },
      ],
      timeline: {
        title: "One quick request behind one slow one, in the backend's queue (illustration)",
        rows: [
          { label: "Request ahead", segs: [{ text: "slow spell, {spell.backend} ms", value: "spell.backend", tone: "slow" }] },
          { label: "Quick request: client's timer", segs: [{ text: "waits in the queue", value: "spell.backend", tone: "wait" }, { text: "{svc.backend} ms", value: "svc.backend", tone: "work" }] },
          { label: "Same request: server's timer", segs: [{ text: "{svc.backend} ms", value: "svc.backend", tone: "work" }] },
        ],
      },
      camera: { focus: [] },
      body: [
        "In this model the backend runs four times slower for 0.4 seconds, with the same load.",
        "In this model the median barely moves, while p99 rises from {run.p99|ms} to {slow.p99|ms}.",
        "Requests that arrived during the spell sat in the queue, yet the server's own timer calls them quick.",
        "So measure at the client, and don't let your test hide the wait.",
      ],
      callout: { kind: "watch", text: "**Head-of-line blocking**: a few slow requests hold up everything queued behind them." },
      changed: [{ sign: "~", text: "The backend slows for 0.4 s, and p99 grows" }],
    },
    {
      id: "testing",
      lesson: "3.14",
      name: "Test without flattering",
      title: "Your load test must not wait its turn",
      tag: "problem",
      show: ["client", "app", "bqueue", "backendq"],
      links: {},
      flows: [],
      util: {},
      panes: [
        {
          label: "Waits for reply (flattering)",
          show: ["client", "app", "bqueue", "backendq"],
          down: ["backendq"],
          links: { req: "active", "rep-c": "active", "app-q": "active", "q-back": "warn" },
          flows: [
            { link: "req", op: "read", rate: "run.rps", speed: 0.45 },
            { link: "app-q", op: "read", rate: "run.rps", speed: 0.45 },
            { link: "q-back", op: "read", rate: "run.rps", speed: 0.45 },
            { link: "rep-c", op: "reply", rate: "run.rps", speed: 0.45 },
          ],
          util: {},
          queueFill: { bqueue: 0 },
          tags: { client: "waits for reply", bqueue: "queue stays empty", backendq: "slow" },
        },
        {
          label: "Sends on a clock (realistic)",
          show: ["client", "app", "bqueue", "backendq"],
          down: ["backendq"],
          links: { req: "active", "app-q": "active", "q-back": "cut" },
          flows: [
            { link: "req", op: "read", rate: "run.rps" },
            { link: "app-q", op: "read", rate: "run.rps" },
            { link: "q-back", op: "read", rate: "run.rps", speed: 0.35 },
          ],
          util: {},
          queueFill: { bqueue: 5 },
          flags: [{ at: "client", text: "Sends on a clock, not after each reply", level: "warn" }],
          tags: { bqueue: "queue builds up", backendq: "slow" },
        },
      ],
      chips: [],
      camera: { focus: ["client", "app", "bqueue", "backendq"] },
      body: [
        "In the Waits for reply view, the test client sends each request only after the last reply, so it slows whenever the server does.",
        "Its queue never builds, and it reports a tail far better than real users see.",
        "In the Sends on a clock view, requests go out on schedule, whatever the replies are doing.",
        "One more thing makes the tail worse: a request that calls many backends.",
      ],
      callout: { kind: "watch", text: "Real users don't wait for each other, so neither should your test." },
      changed: [{ sign: "+", text: "Two views: a client that waits and one on a clock" }],
    },
    {
      id: "amplify",
      lesson: "3.15",
      name: "Many calls, one slow",
      opLabels: { fanout: "Parallel call" },
      timeline: {
        title: "The calls of one request, side by side (example times, as in the book's Figure 1-5)",
        scale: 487,
        barrier: "The reply waits for the slowest call",
        rows: [
          ...CALL_MS.map((ms, i) => ({ label: `Call ${i + 1}`, when: `call.${i + 1}`, segs: [{ text: `${ms} ms`, value: ms, tone: ms > 400 ? ("slow" as const) : ("work" as const) }] })),
          { label: "and {calls.more} more calls", when: "calls.over", segs: [] },
        ],
      },
      title: "Many backend calls per request",
      tag: "problem",
      show: ["client", "app", "backends"],
      links: { req: "active", "rep-c": "async", calls: "active", "slow-rep": "warn" },
      flows: [
        { link: "req", op: "read", rate: "run.rps" },
        { link: "calls", op: "fanout", rate: "run.rps", fanout: "calls" },
        { link: "slow-rep", op: "reply", rate: "run.rps", speed: 0.35 },
        { link: "rep-c", op: "reply", rate: "run.rps", speed: 0.35 },
      ],
      util: {},
      tags: { backends: "{calls} calls each" },
      linkTags: { "slow-rep": "slowest" },
      control: { id: "calls", label: "Backend calls per request", min: 1, max: 100, scale: "log", input: "calls", unit: "calls" },
      chips: [
        { id: "calls", label: "Calls per request", metric: "calls", format: "int" },
        { id: "share", label: "Slow calls (example)", metric: "slow.share", format: "pct" },
        { id: "chance", label: "Requests that wait on a slow call", metric: "chance", format: "pct", level: "warn" },
      ],
      camera: { focus: ["client", "app", "backends"] },
      body: [
        "Your app now calls several backends in parallel for each request, and the reply waits for the slowest call.",
        "In this model one call in a hundred is slow, so with {calls} calls, {chance|pct} of requests include one.",
        "That is **tail latency amplification**: at a hundred calls most requests are slow, though most calls are fast.",
        "So when load outgrows one machine, what are your options?",
      ],
      card: { label: "Book's Figure 1-5", text: "Seven backend calls: six finish in 76 to 143 ms, one takes 487 ms, and the user waits 487 ms." },
      callout: { kind: "watch", text: "The more backend calls a request makes, the more of your users meet the tail." },
      predict: {
        question: "One backend call in a hundred is slow. Each user request makes several calls in parallel and waits for all of them. What share of user requests is slow?",
        options: [{ id: "less", label: "Under 1%" }, { id: "same", label: "About 1%, like the calls" }, { id: "more", label: "More than 1%" }],
        answer: "more",
        why: "A request waits for its slowest call, so the more calls it makes, the likelier one of them is slow. With {calls} calls, {chance|pct} of requests wait on a slow call (our example arithmetic).",
        ref: PERF,
      },
      changed: [{ sign: "+", text: "A slider for calls per request" }],
    },
  ],
};

export const latencyBlock: SceneBlock = {
  scene: latency,
  title: "Measuring response time",
  covers: ["3.7", "3.8", "3.9", "3.10", "3.11", "3.12", "3.13", "3.14", "3.15"],
  // The value is whichever slider the step has: backend calls, or the SLO step's slow spell.
  metrics: (v: number) => ({ ...latencyMetrics(v), ...spikeMetrics(v) }),
  series: latencySeries,
  slider: 10,
};
