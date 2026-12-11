// Scene "Reliability: expect faults, prevent failures" (DDIA 1e, ch. 1, Reliability; lesson.md steps 2.1-2.7).
// Steps hold names of metrics, never numbers. The numbers are in `reliabilityMetrics` below, each one
// a fact from the book (cited) or plain arithmetic on one, or an example marked as such in its label.
// Nothing here is simulated: faults are not load, so there is no queueing result to bind.
import type { LinkStyle, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const REL = { book: "ddia-1e", chapter: 1, section: "Reliability" };
const HARD = { book: "ddia-1e", chapter: 1, section: "Hardware Faults" };
const SOFT = { book: "ddia-1e", chapter: 1, section: "Software Errors" };
const HUMAN = { book: "ddia-1e", chapter: 1, section: "Human Errors" };
const WHY = { book: "ddia-1e", chapter: 1, section: "How Important Is Reliability?" };

// Book facts: 10,000 disks with a mean time to failure of 10 to 50 years each (DDIA 1e, ch. 1,
// Hardware Faults); hardware is involved in 10 to 25% of outages (Human Errors).
const DISKS = 10_000;
const LIFE_YEARS = 30; // an MTTF in the middle of the book's 10 to 50 years, so the sum lands on its "about one a day"
const SERVERS = 3;
const LOAD = 1.5; // example load in servers' worth, so three servers run at 50%

const perServer = (up: number) => LOAD / up;

// The disks step's slider is the fleet size; its what-if picks an MTTF from the book's range. Deaths
// are plain arithmetic: disks / MTTF, the average rate, not a simulation.
export const MTTFS = [10, 30, 50] as const;
export function fleetMetrics(disks: number): Metrics {
  const m: Metrics = { "fleet.n": disks, "fleet.perBay": Math.max(1, disks / 100) }; // the rack draws at most 100 bays
  for (const y of MTTFS) {
    m[`fleet.perYear.${y}`] = disks / y;
    m[`fleet.perDay.${y}`] = disks / (y * 365);
    m[`fleet.gap.${y}`] = (y * 365) / disks; // days between deaths, on average
  }
  return m;
}

const RPS = 600; // example request rate: it sets how many packets are drawn and is never shown as a number

// The failure step's slider is the traffic, in % of one server's capacity (our example). With `up`
// servers left, each runs at load/up; whatever is beyond their capacity fails.
export function loadMetrics(pct: number): Metrics {
  const load = pct / 100;
  const m: Metrics = { "load.pct": load };
  for (const up of [3, 2, 1, 0]) {
    const served = up === 0 ? 0 : Math.min(1, up / load);
    m[`load.util.${up}`] = up === 0 ? 0 : load / up;
    m[`load.err.${up}`] = 1 - served;
    m[`load.ok.${up}`] = RPS * served; // packet rates: how many replies and errors to draw
    m[`load.fail.${up}`] = RPS * (1 - served);
    m[`load.failing.${up}`] = served < 1 ? 1 : 0;
  }
  return m;
}

// The cascade step's slider is Service C's latency in ms. Our example (not the book's): 200 requests/s
// reach each service, each has 20 workers, and each spends 10 ms of its own. A caller's worker waits
// while its callee works, so its busy level is rate × (own time + callee's time) / workers (Little's
// law). A timeout caps B's wait on C; a circuit breaker stops B calling C at all once C is slow.
const CASCADE = { rps: 200, workers: 20, ownMs: 10, timeoutMs: 100 };
export function cascadeMetrics(cMs: number): Metrics {
  const util = (ms: number) => (CASCADE.rps * ms) / 1000 / CASCADE.workers;
  const m: Metrics = { "cas.cMs": cMs };
  const designs = { none: cMs, timeout: Math.min(cMs, CASCADE.timeoutMs), breaker: 0 };
  for (const [d, wait] of Object.entries(designs)) {
    const b = CASCADE.ownMs + wait, a = CASCADE.ownMs + b;
    m[`cas.${d}.c`] = util(cMs);
    m[`cas.${d}.b`] = util(b);
    m[`cas.${d}.a`] = util(a);
    m[`cas.${d}.aMs`] = a; // what a user waits, at least
  }
  m["cas.timeoutMs"] = CASCADE.timeoutMs;
  return m;
}

export const reliabilityMetrics: Metrics = {
  rps: RPS,
  expectations: 4, // correct, tolerant of odd use, fast enough, secure
  servers: SERVERS,
  "up.all": SERVERS,
  "up.one": SERVERS - 1,
  "up.none": 0,
  "util.all": perServer(SERVERS),
  "util.one": perServer(SERVERS - 1),
  "up.3": 3, "up.2": 2, "up.1": 1, "up.0": 0,
  "up.two": 1, // what-if: two servers down (example)
  "util.two": perServer(1), // the same example load on the one server left
  "hardware.down": 1, // what-if: a hardware fault takes out one machine
  "served.all": 1,
  "served.none": 0,
  "restart.ms": 1000, // example: the orchestrator restarts a killed process in about a second
  disks: DISKS,
  "mttf.low": 10, // years, book fact
  "mttf.high": 50,
  "disks.perYear": DISKS / LIFE_YEARS,
  "disks.perDay": DISKS / (LIFE_YEARS * 365),
  ...fleetMetrics(DISKS), // the disks step's slider replaces these with its own fleet size
  ...loadMetrics(150), // and the failure step's slider these, with its traffic
  ...cascadeMetrics(400), // and the cascade step's slider these, with C's latency
  "bug.down": SERVERS, // every copy runs the same code
  "cascade.a": 0.6, // examples: each slow service queues work for the next
  "cascade.b": 1.3,
  "cascade.c": 2.6,
  // The rollback step (our example): the share of users whose requests reach a badly configured
  // server, and the packet rates that draw them, for each way of rolling a change out.
  "roll.all": 1, "roll.canary": 1 / 3, "roll.back": 0,
  "roll.ok.all": 0, "roll.fail.all": RPS,
  "roll.ok.canary": (RPS * 2) / 3, "roll.fail.canary": RPS / 3,
  "roll.ok.back": RPS, "roll.fail.back": 0,
  "hardware.high": 0.25, // hardware is involved in 10 to 25% of outages
  "backups": 0,
};

const cascadeView = (d: "none" | "timeout" | "breaker") => ({
  links: { "u-ca": "active", "ca-cb": d === "none" ? "warn" : "active", "cb-cc": d === "breaker" ? "cut" : "warn" } as const,
  flows: [
    { link: "u-ca", op: "read" as const, rate: "rps" },
    { link: "ca-cb", op: "read" as const, rate: "rps", speed: d === "none" ? 0.6 : 1 },
    ...(d === "breaker" ? [] : [{ link: "cb-cc", op: "read" as const, rate: "rps", speed: d === "none" ? 0.4 : 0.8 }]),
  ],
  util: { ca: `cas.${d}.a`, cb: `cas.${d}.b`, cc: `cas.${d}.c` },
  stacks: { ca: `cas.${d}.a`, cb: `cas.${d}.b`, cc: `cas.${d}.c` },
  tags: { cc: "{cas.cMs|ms} a call", ...(d === "timeout" ? { cb: "gives up at {cas.timeoutMs|ms}" } : d === "breaker" ? { cb: "breaker open" } : {}) },
  flags: d === "breaker" ? [{ at: "cb", text: "C's feature is off for now", level: "warn" as const }] : [],
  chips: [
    { id: "a", label: "Service A busy (example)", metric: `cas.${d}.a`, format: "pct" as const, levelFrom: `cas.${d}.a` },
    { id: "b", label: "Service B busy (example)", metric: `cas.${d}.b`, format: "pct" as const, levelFrom: `cas.${d}.b` },
    { id: "c", label: "Service C busy (example)", metric: `cas.${d}.c`, format: "pct" as const, levelFrom: `cas.${d}.c` },
  ],
});

// The rollback step: which servers carry the bad config, and what users get.
const rollView = (mode: "all" | "canary" | "back") => {
  const bad = mode === "all" ? ["s1", "s2", "s3"] : mode === "canary" ? ["s1"] : [];
  return {
    down: bad,
    links: {
      "u-lb": "active", "lb-u": mode === "back" ? "active" : "warn",
      "lb-s1": bad.includes("s1") ? "warn" : "active", "lb-s2": bad.includes("s2") ? "warn" : "active", "lb-s3": bad.includes("s3") ? "warn" : "active",
      ...(mode === "back" ? { "o-s1": "async" } : mode === "canary" ? { "o-s1": "warn" } : { "o-s1": "warn", "o-s2": "warn", "o-s3": "warn" }),
    } as Record<string, LinkStyle>,
    flows: [
      { link: "u-lb", op: "read" as const, rate: "rps" },
      { link: "lb-u", op: "reply" as const, rate: `roll.ok.${mode}` },
      { link: "lb-u", op: "fail" as const, rate: `roll.fail.${mode}` },
      ...(mode === "back" ? [{ link: "o-s1", op: "write" as const, rate: "rps", quiet: true }] : []),
    ],
    util: {},
    flags: bad.map((at) => ({ at, text: "Bad config", level: "bad" as const })),
    tags: (mode === "back" ? { operator: "one click", s1: "rolled back" } : mode === "canary" ? { operator: "to one server first" } : { operator: "to every server" }) as Record<string, string>,
    chips: [{ id: "affected", label: "Users getting errors (example)", metric: `roll.${mode}`, format: "pct" as const, level: mode === "back" ? "ok" as const : mode === "canary" ? "warn" as const : "bad" as const }],
  };
};

const SERVERS_ON = ["s1", "s2", "s3"];
// The failure step with `up` servers alive: the first 3 - up are down.
const loadView = (up: number) => {
  const down = SERVERS_ON.slice(0, 3 - up), live = SERVERS_ON.slice(3 - up);
  return {
    down,
    links: { "u-lb": "active", "lb-u": "warn", "lb-s1": up >= 3 ? "active" : "cut", "lb-s2": up >= 2 ? "active" : "cut", "lb-s3": up >= 1 ? "active" : "cut" } as const,
    flows: [
      { link: "u-lb", op: "read" as const, rate: "rps" },
      { link: "lb-u", op: "reply" as const, rate: `load.ok.${up}` },
      { link: "lb-u", op: "fail" as const, rate: `load.fail.${up}` },
      ...live.map((id) => ({ link: `lb-${id}`, op: "read" as const, rate: `load.ok.${up}` })),
    ],
    util: Object.fromEntries(live.map((id) => [id, `load.util.${up}`])),
    flags: [
      ...down.map((at) => ({ at, text: "Down", level: "bad" as const })),
      { at: "lb", text: "Failure: {load.err." + up + "|pct} errors", level: "bad" as const, when: `load.failing.${up}` },
    ],
    chips: [
      { id: "up", label: "Servers up (of 3, example)", metric: `up.${up}`, format: "int" as const, level: up === 3 ? "ok" as const : up === 0 ? "bad" as const : "warn" as const },
      { id: "busy", label: "Each live server's load", metric: `load.util.${up}`, format: "pct" as const, levelFrom: `load.util.${up}` },
      { id: "err", label: "Requests failing", metric: `load.err.${up}`, format: "pct" as const, levelFrom: `load.util.${up}` },
    ],
  };
};

const fleetStep = (y: number) => ({
  fleet: { fleet: { disks: "fleet.n", perDay: `fleet.perDay.${y}` } },
  chips: [
    { id: "per-year", label: `Disks lost a year (MTTF ${y} years)`, metric: `fleet.perYear.${y}`, format: "int" as const, level: "warn" as const },
    { id: "gap", label: "Time between deaths, on average", metric: `fleet.gap.${y}`, format: "days" as const, level: "warn" as const },
  ],
});

export const reliability: SceneSpec = {
  id: "reliability",
  title: "Reliability: expect faults, prevent failures",
  entities: [
    { id: "users", kind: "crowd", at: [-2, 3], label: "Users", priority: 3,
      explain: { line: "The people who depend on the service working", why: ["They send requests and expect correct, timely answers.", "Whether they are let down is what turns a fault into failure."], ref: REL } },
    { id: "svc", kind: "app_server", at: [5, 3.5], label: "Your service", priority: 4,
      explain: { line: "The system that answers your users’ requests", why: ["It should keep doing its job even when a part misbehaves.", "Users judge the whole of it, not its separate pieces."], ref: REL } },
    { id: "svc1", kind: "app_server", scale: 0.85, at: [5.15, -2.4], label: "Replica A", priority: 3,
      explain: { line: "One of two copies doing the same job", why: ["A replica is a duplicate that can take over work.", "Because there is more than one, one misbehaving need not stop the service."], ref: REL } },
    { id: "svc2", kind: "app_server", scale: 0.85, at: [11, 3.65], label: "Replica B", priority: 3,
      explain: { line: "A second copy, used here to show a fault", why: ["It shares the work of the service with the other copy.", "When it misbehaves, the service must still behave properly."], ref: REL } },
    // The four expectations, as checks that stay on while Replica B misbehaves.
    { id: "ok-result", kind: "code", scale: 0.6, rows: 2, at: [3, 12], label: "✓ Right", priority: 3,
      explain: { line: "A check that users get the correct result", why: ["The service must do what the user actually expected.", "A reliable system keeps this true even while something is broken."], ref: REL } },
    { id: "ok-odd", kind: "code", scale: 0.6, rows: 2, at: [7, 8], label: "✓ Odd use", priority: 3,
      explain: { line: "A check that unusual use is handled safely", why: ["People make mistakes and use things in unexpected ways.", "The service should cope rather than break."], ref: REL } },
    { id: "ok-fast", kind: "code", scale: 0.6, rows: 2, at: [6, 15], label: "✓ Fast", priority: 3,
      explain: { line: "A check that replies still arrive quickly enough", why: ["Right answers that arrive too late are little use.", "The speed must hold under the expected amount of work."], ref: REL } },
    { id: "ok-secure", kind: "code", scale: 0.6, rows: 2, at: [10, 11], label: "✓ Secure", priority: 3,
      explain: { line: "A check that strangers are kept out", why: ["Only people with permission may see or change things.", "A fault must not open that door."], ref: REL } },
    { id: "orch", kind: "app_server", variant: "monitor", tone: "neutral", at: [16.2, 0.5], label: "Orchestrator", priority: 3,
      explain: { line: "A supervisor that restarts programs that have stopped", why: ["An orchestrator watches processes, meaning running programs.", "When one is killed, it starts a replacement without waiting for a person."], ref: REL } },
    { id: "lb", kind: "load_balancer", at: [4.5, 3.5], label: "Load balancer", priority: 3,
      explain: { line: "A traffic director that shares requests between servers", why: ["It sends each request to one of the servers behind it.", "It can stop using a broken one, so users need not notice."], ref: REL } },
    { id: "s1", kind: "app_server", at: [4.7, -5.5], label: "Server 1", instances: 2, priority: 3,
      explain: { line: "One of several machines running the service", why: ["It does a share of the work behind the load balancer.", "With others beside it, losing this one need not stop the service."], ref: HARD } },
    { id: "s2", kind: "app_server", at: [10.7, 0.5], label: "Server 2", instances: 2, priority: 3,
      explain: { line: "Another server doing the same job", why: ["It takes requests passed on by the load balancer.", "It runs the same software, so it can share the same bug."], ref: SOFT } },
    { id: "s3", kind: "app_server", at: [13.7, 3.5], label: "Server 3", instances: 2, priority: 3,
      explain: { line: "A third server sharing the same work", why: ["It gives the group spare room when another machine is out.", "Spare capacity is what makes redundancy (having extras) useful."], ref: HARD } },
    { id: "monkey", kind: "author", at: [14.1, -5.1], label: "Chaos Monkey", priority: 2,
      explain: { line: "A tool that deliberately kills programs at random", why: ["It causes faults on purpose to test how the system copes.", "Weak recovery gets found early, while people are ready to fix it."], ref: REL } },
    { id: "fleet", kind: "database", variant: "fleet", scale: 2.4, at: [6, 3.5], label: "Disk fleet", priority: 4,
      explain: { line: "A very large collection of hard disks", why: ["Each disk rarely fails, but there are so many of them.", "So the system must expect broken disks as normal events."], ref: HARD } },
    // The machine step's cutaway: one server's insides, two power supplies over a mirrored pair of disks.
    { id: "chassis", kind: "cells", variant: "page", rows: 2, cells: 4, scale: 1.8, at: [5, 2.5], label: "One server, opened up", priority: 4,
      explain: { line: "Inside one machine: redundant parts", why: ["Two power supplies, and disks mirrored in a RAID pair.", "One part can die and the box keeps running; the whole box still can."], ref: HARD } },
    { id: "input", kind: "author", at: [-1.2, 3.8], label: "One bad input", priority: 2,
      explain: { line: "A piece of data that triggers a hidden bug", why: ["Every server runs the same code, so each reacts the same way.", "It shows why spare machines cannot protect against shared software errors."], ref: SOFT } },
    { id: "operator", kind: "author", at: [14.1, -5.1], label: "Operator", priority: 2,
      explain: { line: "A person who changes the system’s settings", why: ["They send configuration (the settings) out to the servers.", "People make mistakes, so changes should be easy to check and undo."], ref: HUMAN } },
    { id: "ca", kind: "app_server", at: [6, 3.5], label: "Service A", priority: 3,
      explain: { line: "The first service in a chain of three", why: ["It answers users but needs the next service to finish.", "Delays further down the chain reach users through it."], ref: SOFT } },
    { id: "cb", kind: "app_server", at: [11, 3.5], label: "Service B", priority: 3,
      explain: { line: "The middle service, between A and C", why: ["It takes work from A and relies on C.", "If C stalls, work piles up here and spreads backwards."], ref: SOFT } },
    { id: "cc", kind: "app_server", at: [16, 3.5], label: "Service C", priority: 3,
      explain: { line: "The last service, which the others rely on", why: ["It does the final part of each request.", "One slow part at the end can drag down the whole chain."], ref: SOFT } },
    { id: "photos", kind: "app_server", at: [6, 3.5], label: "Photo app", priority: 3,
      explain: { line: "An everyday app where a parent keeps photos", why: ["It saves pictures and shows them again later.", "People trust it with memories they cannot recreate."], ref: WHY } },
    { id: "album", kind: "database", at: [6, -2.5], label: "Family albums", priority: 3,
      explain: { line: "The database holding the family’s photo albums", why: ["It is the one place the app keeps these pictures.", "If its data is damaged, something precious may be lost."], ref: WHY } },
    { id: "backup", kind: "database", at: [11, 3.5], label: "Backup", priority: 3,
      explain: { line: "A spare copy of the albums that is missing", why: ["A backup is a separate copy kept for restoring lost data.", "The dashed outline shows the app has none to fall back on."], ref: WHY } },
  ],
  links: [
    { id: "u-svc", from: "users", to: "svc", ops: ["read"], offset: -0.35 },
    { id: "svc-u", from: "svc", to: "users", ops: ["reply"], offset: 0.35 },
    { id: "svc-1", from: "svc", to: "svc1", ops: ["read"] },
    { id: "svc-2", from: "svc", to: "svc2", ops: ["read"] },
    { id: "u-lb", from: "users", to: "lb", ops: ["read"], offset: -0.35 },
    { id: "lb-u", from: "lb", to: "users", ops: ["reply"], offset: 0.35 },
    { id: "lb-s1", from: "lb", to: "s1", ops: ["read"] },
    { id: "lb-s2", from: "lb", to: "s2", ops: ["read"], offset: -0.6, bend: "x" },
    { id: "lb-s3", from: "lb", to: "s3", ops: ["read"] },
    { id: "m-s2", from: "monkey", to: "s2", ops: ["kill"], offset: -0.6, bend: "y" },
    { id: "r-s2", from: "orch", to: "s2", ops: ["restart"] },
    { id: "b-lb", from: "input", to: "lb", ops: ["bad input"] },
    { id: "o-s1", from: "operator", to: "s1", ops: ["config"] },
    { id: "o-s2", from: "operator", to: "s2", ops: ["config"], offset: -0.6, bend: "y" },
    { id: "o-s3", from: "operator", to: "s3", ops: ["config"] },
    { id: "u-ca", from: "users", to: "ca", ops: ["read"] },
    { id: "ca-cb", from: "ca", to: "cb", ops: ["read"] },
    { id: "cb-cc", from: "cb", to: "cc", ops: ["read"] },
    { id: "u-photos", from: "users", to: "photos", ops: ["read"] },
    { id: "photos-album", from: "photos", to: "album", ops: ["write"] },
    { id: "photos-backup", from: "photos", to: "backup", ops: ["write"] },
  ],
  legend: ["read", "write", "reply", "fail"],
  steps: [
    {
      id: "working",
      lesson: "2.1",
      name: "Working correctly",
      title: "Your users expect four things",
      tag: "setup",
      show: ["users", "svc", "svc1", "svc2", "ok-result", "ok-odd", "ok-fast", "ok-secure"],
      down: ["svc2"],
      links: { "u-svc": "active", "svc-u": "active", "svc-1": "active", "svc-2": "cut" },
      flows: [
        { link: "u-svc", op: "read", rate: "rps" },
        { link: "svc-u", op: "reply", rate: "rps" },
        { link: "svc-1", op: "read", rate: "rps" },
        { link: "svc-2", op: "fail", rate: "rps" },
      ],
      util: {},
      flags: [{ at: "svc2", text: "One part is misbehaving", level: "warn" }],
      tags: { svc: "still answers" },
      chips: [{ id: "expect", label: "Expectations still met (of 4)", metric: "expectations", format: "int" }],
      camera: { focus: ["users", "svc", "svc1", "svc2", "ok-result", "ok-odd", "ok-fast", "ok-secure"], phoneFocus: ["svc", "ok-result", "ok-odd", "ok-fast", "ok-secure"], phoneShow: ["svc", "svc2"] },
      card: { label: "Four expectations", text: "The right result. Survives odd use. Fast enough. Keeps strangers out." },
      body: [
        "Your app has real users now, and one of its parts has started to misbehave.",
        "Yet all four tiles stay on: users still get everything they expect.",
        "Those four, kept together, are what working correctly means.",
        "So what exactly broke here, and when would users notice?",
      ],
      callout: { kind: "key", text: "**Reliability** means staying correct while things go wrong." },
      changed: [{ sign: "+", text: "Four expectation tiles beside the service" }],
    },
    {
      id: "fault",
      lesson: "2.2",
      name: "A fault",
      title: "Server 1 breaks, and users don't notice",
      tag: "problem",
      show: ["users", "lb", "s1", "s2", "s3"],
      down: ["s1"],
      links: { "u-lb": "active", "lb-u": "active", "lb-s1": "cut", "lb-s2": "active", "lb-s3": "active" },
      flows: [
        { link: "u-lb", op: "read", rate: "rps" },
        { link: "lb-u", op: "reply", rate: "rps" },
        { link: "lb-s2", op: "read", rate: "rps" },
        { link: "lb-s3", op: "read", rate: "rps" },
      ],
      util: { s2: "util.one", s3: "util.one" },
      flags: [{ at: "s1", text: "Fault: this server is down", level: "bad" }],
      chips: [
        { id: "up", label: "Servers up (of 3, example)", metric: "up.one", format: "int", level: "warn" },
        { id: "served", label: "Users served", metric: "served.all", format: "pct" },
      ],
      camera: { focus: ["users", "lb", "s1", "s2", "s3"], phoneFocus: ["lb", "s1", "s2"] },
      body: [
        "Your app now runs on three servers behind a load balancer, which spreads requests across them.",
        "Server 1 dies, and the balancer stops sending it work.",
        "In this model the other two each run at {util.one|pct}, and every user is still served.",
        "That dead server is a **fault**; how many more can you take before users notice?",
      ],
      callout: { kind: "good", text: "Expect faults, and design so they do not turn into failures." },
      whatIf: {
        label: "Servers down",
        base: "One down",
        options: [
          {
            id: "two", label: "Two down", ref: REL,
            note: "Two faults at once. The last server would need {util.two|pct} of its capacity for this example load, so requests pile up: the faults are turning into a failure.",
            down: ["s1", "s2"],
            links: { "u-lb": "active", "lb-u": "active", "lb-s1": "cut", "lb-s2": "cut", "lb-s3": "warn" },
            flows: [
              { link: "u-lb", op: "read", rate: "rps" },
              { link: "lb-u", op: "reply", rate: "rps" },
              { link: "lb-s3", op: "read", rate: "rps" },
            ],
            util: { s3: "util.two" },
            flags: [
              { at: "s1", text: "Down", level: "bad" },
              { at: "s2", text: "Down", level: "bad" },
              { at: "s3", text: "{util.two|pct} of capacity", level: "bad" },
            ],
            chips: [
              { id: "up", label: "Servers up (of 3, example)", metric: "up.two", format: "int", level: "bad" },
              { id: "busy", label: "Last server's load (example)", metric: "util.two", format: "pct", levelFrom: "util.two" },
            ],
          },
          {
            id: "all", label: "All three down", ref: REL,
            note: "Nothing is left to answer requests, so users see errors. The faults have become a failure of the whole service.",
            down: ["s1", "s2", "s3"],
            links: { "u-lb": "active", "lb-u": "cut", "lb-s1": "cut", "lb-s2": "cut", "lb-s3": "cut" },
            flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-u", op: "fail", rate: "rps" }],
            util: {},
            flags: [
              { at: "lb", text: "Failure: nothing left to serve users", level: "bad" },
              { at: "s1", text: "Down", level: "bad" },
              { at: "s2", text: "Down", level: "bad" },
              { at: "s3", text: "Down", level: "bad" },
            ],
            chips: [
              { id: "up", label: "Servers up (of 3, example)", metric: "up.none", format: "int", level: "bad" },
              { id: "served", label: "Users served", metric: "served.none", format: "pct", level: "bad" },
            ],
          },
        ],
      },
      changed: [{ sign: "~", text: "Server 1 marked down; servers 2 and 3 carry more load" }],
    },
    {
      id: "failure",
      lesson: "2.2",
      name: "A failure",
      title: "Faults add up, and users see errors",
      tag: "problem",
      show: ["users", "lb", "s1", "s2", "s3"],
      ...loadView(1),
      control: { id: "traffic", label: "Traffic, % of one server's capacity (example)", min: 50, max: 300, scale: "linear", input: "traffic", unit: "percent", start: 150 },
      camera: { focus: ["users", "lb", "s1", "s2", "s3"], phoneFocus: ["lb", "s2", "s3"] },
      body: [
        "Two servers are down, and one still runs: drag the traffic and watch the error rate.",
        "In this model, once traffic passes the live servers' capacity, the excess fails and users get errors.",
        "That is a **failure**: the service as a whole stops giving users what they need, even with a server still up.",
        "A system that survives some kinds of fault is **fault-tolerant**, and none survives every kind.",
      ],
      callout: { kind: "watch", text: "Failure is a user's word. A fault is the system's." },
      whatIf: {
        label: "Servers up",
        base: "One left",
        options: [
          { id: "three", label: "All three", ref: REL, note: "No faults: three servers share the traffic, so even 300% of one server's capacity fits.", ...loadView(3) },
          { id: "two", label: "Two left", ours: true, note: "One fault. Two servers cope up to 200% of one server's capacity; above that, requests start failing.", ...loadView(2) },
          { id: "none", label: "None left", ref: REL, note: "Nothing is left to answer, so every request fails at any traffic.", ...loadView(0) },
        ],
      },
      changed: [{ sign: "+", text: "A traffic slider; errors flow back to users once load passes what the live servers can carry" }],
    },
    {
      id: "chaos",
      lesson: "2.3",
      name: "Break things",
      opLabels: { write: "Restart" },
      title: "Break servers on purpose, before a real fault does",
      tag: "solution",
      show: ["users", "lb", "s1", "s2", "s3", "monkey", "orch"],
      down: ["s2"],
      links: { "u-lb": "active", "lb-s1": "active", "lb-s2": "cut", "lb-s3": "active", "m-s2": "cut" },
      flows: [
        { link: "u-lb", op: "read", rate: "rps" },
        { link: "lb-s1", op: "read", rate: "rps" },
        { link: "lb-s3", op: "read", rate: "rps" },
        { link: "m-s2", op: "fail", rate: "rps" },
      ],
      util: { s1: "util.one", s3: "util.one" },
      flags: [{ at: "s2", text: "Killed, restarting", level: "warn" }],
      panes: [
        {
          label: "1 · Kill",
          show: ["users", "lb", "s1", "s2", "s3", "monkey", "orch"],
          down: ["s2"],
          links: { "u-lb": "active", "lb-s1": "active", "lb-s2": "cut", "lb-s3": "active", "m-s2": "warn" },
          flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-s1", op: "read", rate: "rps" }, { link: "lb-s3", op: "read", rate: "rps" }, { link: "m-s2", op: "fail", rate: "rps" }],
          util: { s1: "util.one", s3: "util.one" },
          flags: [{ at: "s2", text: "Killed", level: "bad" }],
          phoneFocus: ["monkey", "s2"],
        },
        {
          label: "2 · Restart",
          show: ["users", "lb", "s1", "s2", "s3", "monkey", "orch"],
          down: ["s2"],
          links: { "u-lb": "active", "lb-s1": "active", "lb-s2": "cut", "lb-s3": "active", "r-s2": "async" },
          flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-s1", op: "read", rate: "rps" }, { link: "lb-s3", op: "read", rate: "rps" }, { link: "r-s2", op: "write", rate: "rps" }],
          util: { s1: "util.one", s3: "util.one" },
          flags: [{ at: "s2", text: "Restarting", level: "warn" }],
          phoneFocus: ["orch", "s2"],
        },
        {
          label: "3 · Healthy again",
          show: ["users", "lb", "s1", "s2", "s3", "monkey", "orch"],
          links: { "u-lb": "active", "lb-s1": "active", "lb-s2": "active", "lb-s3": "active" },
          flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-s1", op: "read", rate: "rps" }, { link: "lb-s2", op: "read", rate: "rps" }, { link: "lb-s3", op: "read", rate: "rps" }],
          util: { s1: "util.all", s2: "util.all", s3: "util.all" },
          phoneFocus: ["lb", "s2"],
        },
      ],
      chips: [{ id: "restart", label: "Restart time (example)", metric: "restart.ms", format: "ms" }],
      camera: { focus: ["users", "lb", "s1", "s2", "s3", "monkey", "orch"], phoneFocus: ["monkey", "s2", "orch"] },
      body: [
        "You can't wait for a real fault to learn whether the other servers really take over.",
        "So a chaos tool kills one server process at random, with no warning; the views step through the kill, restart and recovery.",
        "In this model the restart takes {restart.ms|ms}, and the other servers carry the load meanwhile.",
        "Which faults will reach you most often, though?",
      ],
      callout: { kind: "key", text: "Deliberate faults keep fault-tolerance machinery honest." },
      changed: [{ sign: "+", text: "Three views: kill, restart, healthy again" }],
    },
    {
      id: "disks",
      lesson: "2.4",
      name: "Disks fail daily",
      title: "Your fleet grows, and disks die daily",
      tag: "problem",
      show: ["fleet"],
      links: {},
      flows: [],
      util: {},
      ...fleetStep(30),
      tags: { fleet: "one bay = {fleet.perBay} disks" },
      control: { id: "fleet", label: "Disks in the fleet", min: 10, max: 100_000, scale: "log", input: "disks", unit: "disks", start: DISKS },
      camera: { focus: ["fleet"], phoneFocus: ["fleet"] },
      body: [
        "Your fleet keeps growing, and every machine is full of disks.",
        "Each disk's mean time to failure (MTTF) is 10 to 50 years, which sounds safe.",
        "In this model {fleet.n} disks at a 30-year MTTF lose one about every {fleet.gap.30|days}: watch the bays go red.",
        "Drag the fleet from 10 disks to 100,000: a rare event becomes a daily chore. How do you keep serving users through that?",
      ],
      callout: { kind: "key", text: "At scale, hardware faults stop being rare and become routine." },
      whatIf: {
        label: "Disk MTTF",
        base: "30 years",
        options: [
          { id: "mttf10", label: "10 years", ours: true, note: "The low end of the book's range: deaths come three times as often as at 30 years.", ...fleetStep(10) },
          { id: "mttf50", label: "50 years", ref: HARD, note: "The high end of the book's range: still about {fleet.perYear.50} disks a year across {fleet.n}.", ...fleetStep(50) },
        ],
      },
      changed: [{ sign: "+", text: "A rack of disk bays; a clock ticks and dead drives are swapped out" }],
    },
    {
      id: "machine",
      lesson: "2.4",
      name: "Survive a machine",
      title: "Survive losing a whole machine",
      tag: "solution",
      // Base: the cutaway. One PSU and one disk of the mirror have died, and the box runs on.
      show: ["chassis"],
      links: {}, flows: [], util: {},
      cells: { chassis: { text: ["PSU A", "PSU B", "Disk 1", "Mirror"], bad: [0, 2] } },
      flags: [{ at: "chassis", text: "Two parts dead, still running", level: "warn" }],
      chips: [{ id: "served", label: "Users served", metric: "served.all", format: "pct" }],
      whatIf: {
        label: "Then",
        base: "Inside one box",
        options: [
          {
            id: "box", label: "Lose the whole box", ref: HARD,
            note: "Spare parts make a box fail less often, not never. If this is your only machine, everything stops until it is replaced.",
            show: ["chassis"], down: ["chassis"],
            cells: { chassis: { text: ["PSU A", "PSU B", "Disk 1", "Mirror"], bad: [0, 1, 2, 3] } },
            flags: [{ at: "chassis", text: "Machine lost", level: "bad" }],
            chips: [{ id: "served", label: "Users served (one machine)", metric: "served.none", format: "pct", level: "bad" }],
          },
          {
            id: "cluster", label: "Across machines", ref: HARD,
            note: "With software that tolerates losing a whole machine, the balancer sends Server 1's work to the other two and users are still served.",
            show: ["users", "lb", "s1", "s2", "s3"], down: ["s1"],
            links: { "u-lb": "active", "lb-u": "active", "lb-s1": "cut", "lb-s2": "active", "lb-s3": "active" },
            flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-u", op: "reply", rate: "rps" }, { link: "lb-s2", op: "read", rate: "rps" }, { link: "lb-s3", op: "read", rate: "rps" }],
            util: { s2: "util.one", s3: "util.one" },
            flags: [{ at: "s1", text: "Machine lost", level: "bad" }],
          },
          {
            id: "rolling", label: "Rolling upgrade", ref: HARD,
            note: "The same tolerance lets you patch one machine at a time: drain it, upgrade it, bring it back, with no downtime.",
            show: ["users", "lb", "s1", "s2", "s3"], highlight: ["s1"],
            links: { "u-lb": "active", "lb-u": "active", "lb-s1": "async", "lb-s2": "active", "lb-s3": "active" },
            flows: [{ link: "u-lb", op: "read", rate: "rps" }, { link: "lb-u", op: "reply", rate: "rps" }, { link: "lb-s2", op: "read", rate: "rps" }, { link: "lb-s3", op: "read", rate: "rps" }],
            util: { s2: "util.one", s3: "util.one" },
            tags: { s1: "upgrading", s2: "next", s3: "then this" },
            flags: [{ at: "s1", text: "Drained for an upgrade", level: "warn" }],
          },
        ],
      },
      card: { label: "Inside one box", text: "Mirrored (RAID) disks, a spare power supply and CPUs that can be swapped while running make one machine fail less often." },
      camera: { focus: ["chassis"], phoneFocus: ["chassis"] },
      body: [
        "Inside one box, a spare power supply and mirrored disks keep it running when one part dies.",
        "Whole machines still fail, so your software is built to carry on without any one of them.",
        "Switch to lose the box, run across machines, or patch them one at a time with no downtime: a rolling upgrade.",
        "But what if the fault is in the software itself, on every machine at once?",
      ],
      callout: { kind: "good", text: "Redundancy makes faults rarer. Tolerance makes them survivable." },
      changed: [{ sign: "+", text: "One server opened up: spare power and mirrored disks; switches lose the box, spread across machines, or roll an upgrade" }],
    },
    {
      id: "bug",
      lesson: "2.5",
      name: "One bug, many nodes",
      title: "What if the bug is in every copy?",
      tag: "problem",
      show: ["input", "lb", "s1", "s2", "s3"],
      down: ["s1", "s2", "s3"],
      links: { "b-lb": "cut", "lb-s1": "cut", "lb-s2": "cut", "lb-s3": "cut" },
      // The balancer retries the request that crashed Server 1 on Server 2, then Server 3: slower
      // packets on each later link draw the order.
      flows: [
        { link: "b-lb", op: "fail", rate: "rps", quiet: true },
        { link: "lb-s1", op: "fail", rate: "rps", quiet: true },
        { link: "lb-s2", op: "fail", rate: "rps", speed: 0.7, quiet: true },
        { link: "lb-s3", op: "fail", rate: "rps", speed: 0.5, quiet: true },
      ],
      util: {},
      flags: [
        { at: "s1", text: "1st crash", level: "bad" },
        { at: "s2", text: "2nd crash", level: "bad" },
        { at: "s3", text: "3rd crash", level: "bad" },
      ],
      chips: [{ id: "down", label: "Servers down at once (of 3, example)", metric: "bug.down", format: "int", level: "bad" }],
      camera: { focus: ["input", "lb", "s1", "s2", "s3"], phoneFocus: ["input", "lb", "s2"] },
      body: [
        "One bad input crashes Server 1, and the balancer's retries crash Server 2 and Server 3 the same way.",
        "Testing, isolating processes, letting them crash and restart, and monitoring the system all help.",
        "A bug need not crash anything to spread, though. What happens when a service just gets slow?",
      ],
      callout: { kind: "watch", text: "Software faults are correlated: they strike many machines at once, so they cause more failures than random hardware faults." },
      predict: {
        question: "One bad input makes a server crash, and every server runs the same code. Do the spare servers keep the service up?",
        options: [{ id: "yes", label: "Yes, the others take over" }, { id: "no", label: "No, they all crash the same way" }],
        answer: "no",
        why: "The bug is in every copy, so the same input brings them all down together. Faults like this are correlated across machines, unlike hardware faults, which mostly strike one machine at a time.",
        ref: SOFT,
      },
      whatIf: {
        label: "Send",
        base: "The poison input",
        options: [
          {
            id: "normal", label: "A normal request", ref: SOFT,
            note: "An ordinary request never touches the bug, so every server answers. The fault lies dormant until the one input that triggers it arrives.",
            show: ["users", "lb", "s1", "s2", "s3"],
            down: [],
            links: { "u-lb": "active", "lb-u": "active", "lb-s1": "active", "lb-s2": "active", "lb-s3": "active" },
            flows: [
              { link: "u-lb", op: "read", rate: "rps" },
              { link: "lb-u", op: "reply", rate: "rps" },
              { link: "lb-s1", op: "read", rate: "rps" },
              { link: "lb-s2", op: "read", rate: "rps" },
              { link: "lb-s3", op: "read", rate: "rps" },
            ],
            util: { s1: "util.all", s2: "util.all", s3: "util.all" },
            flags: [],
            chips: [{ id: "down", label: "Servers down at once (of 3, example)", metric: "up.0", format: "int" }],
          },
          {
            id: "hardware", label: "A hardware fault", ref: SOFT,
            note: "A failed disk or power supply hits one machine, so the other two carry on. Hardware faults are mostly independent; a bug sits in every copy at once.",
            show: ["users", "lb", "s1", "s2", "s3"],
            down: ["s1"],
            links: { "u-lb": "active", "lb-u": "active", "lb-s1": "cut", "lb-s2": "active", "lb-s3": "active" },
            flows: [
              { link: "u-lb", op: "read", rate: "rps" },
              { link: "lb-u", op: "reply", rate: "rps" },
              { link: "lb-s2", op: "read", rate: "rps" },
              { link: "lb-s3", op: "read", rate: "rps" },
            ],
            util: { s2: "util.one", s3: "util.one" },
            flags: [{ at: "s1", text: "Hardware fault", level: "bad" }],
            chips: [{ id: "down", label: "Servers down at once (of 3, example)", metric: "hardware.down", format: "int", level: "warn" }],
          },
        ],
      },
      changed: [{ sign: "+", text: "A poison input crashes Server 1, and each retry crashes the next; a switch sends a normal request instead" }],
    },
    {
      id: "cascade",
      lesson: "2.5",
      name: "A cascade",
      title: "One slow service drags down the next",
      tag: "problem",
      show: ["users", "ca", "cb", "cc"],
      ...cascadeView("none"),
      control: { id: "clatency", label: "Service C's latency, ms (example)", min: 20, max: 2000, scale: "log", input: "cMs", unit: "ms", start: 400 },
      whatIf: {
        label: "B's calls to C",
        base: "Wait for C",
        options: [
          { id: "timeout", label: "Time out at 100 ms", ours: true, note: "B stops waiting after 100 ms and returns an error for that part. Its workers come back sooner, so the pile-up stops at C.", ...cascadeView("timeout") },
          { id: "breaker", label: "Circuit breaker", ours: true, note: "Once C is slow, B stops calling it and fails that part at once. A and B stay healthy; only C's feature is missing.", ...cascadeView("breaker") },
        ],
      },
      camera: { focus: ["users", "ca", "cb", "cc"], phoneFocus: ["cb", "cc"] },
      body: [
        "Drag Service C slower: B's workers sit waiting on C, so B fills up, and then A, waiting on B, fills up too.",
        "In this model each caller's busy level is its rate times the time it waits; the fault cascades back to users.",
        "A runaway process hogging CPU or memory, or any service you depend on turning slow, starts the same chain.",
        "Code isn't the only thing that slips, though: so do the people who run it.",
      ],
      callout: { kind: "watch", text: "A fault in one service can overload every service that depends on it." },
      changed: [{ sign: "+", text: "A latency slider for C, and timeout or circuit-breaker switches on B" }],
    },
    {
      id: "push",
      lesson: "2.6",
      name: "A config push",
      title: "Someone on your team pushes a bad config",
      tag: "problem",
      show: ["users", "lb", "s1", "s2", "s3", "operator"],
      down: ["s1", "s2", "s3"],
      links: { "u-lb": "off", "lb-u": "off", "o-s1": "warn", "o-s2": "warn", "o-s3": "warn", "lb-s1": "off", "lb-s2": "off", "lb-s3": "off" },
      flows: [
        { link: "o-s1", op: "write", rate: "rps" },
        { link: "o-s2", op: "write", rate: "rps" },
        { link: "o-s3", op: "write", rate: "rps" },
      ],
      util: {},
      flags: [
        { at: "s1", text: "Bad config", level: "bad" },
        { at: "s2", text: "Bad config", level: "bad" },
        { at: "s3", text: "Bad config", level: "bad" },
      ],
      chips: [{ id: "hardware", label: "Outages involving hardware (10 to 25%)", metric: "hardware.high", format: "pct" }],
      camera: { focus: ["users", "lb", "s1", "s2", "s3", "operator"], phoneFocus: ["operator", "s2"] },
      body: [
        "An operator pushes one configuration change to every server, and it has a mistake in it.",
        "In a study of large internet services, operator configuration errors topped the causes of outages.",
        "Hardware played a part in only 10 to 25% of them.",
        "How do you make a slip like this cheap?",
      ],
      callout: { kind: "watch", text: "People build and run systems, and people slip. Plan for it." },
      changed: [{ sign: "+", text: "Every server flagged with the bad config" }],
    },
    {
      id: "rollback",
      lesson: "2.6",
      name: "Make it cheap to undo",
      opLabels: { write: "Old config restored" },
      title: "Make the slip cheap to undo",
      tag: "solution",
      show: ["users", "lb", "s1", "s2", "s3", "operator"],
      ...rollView("all"),
      whatIf: {
        label: "Roll the change out",
        base: "All at once",
        options: [
          { id: "canary", label: "Canary: one server first", ours: true, note: "The same bad config reaches one server of three, so in our example a third of users see errors, and you notice before the rest get it.", ...rollView("canary") },
          { id: "back", label: "Canary, then roll back", ref: HUMAN, note: "One click restores the old config on that server. Nobody else ever saw the mistake.", ...rollView("back") },
        ],
      },
      camera: { focus: ["users", "lb", "s1", "s2", "s3", "operator"], phoneFocus: ["s1", "operator"] },
      body: [
        "Push the same bad config all at once, then to one server first, then roll it back.",
        "Rolling out gradually, to a few users first, keeps a slip small; a quick rollback keeps it short.",
        "Sandboxes, safe copies of the system with real data, let people experiment without harm.",
        "Is all this effort worth it for your app?",
      ],
      callout: { kind: "good", text: "You can't stop people slipping, but you can make a slip cheap." },
      changed: [{ sign: "+", text: "A rollout switch: all at once, a canary, then a rollback, with users affected" }],
    },
    {
      id: "photos",
      lesson: "2.7",
      name: "Why it matters",
      title: "Your users trust you with their photos",
      tag: "recap",
      show: ["users", "photos", "album", "backup"],
      ghost: ["backup"],
      down: ["album"],
      links: { "u-photos": "cut", "photos-album": "cut", "photos-backup": "off" },
      flows: [{ link: "u-photos", op: "fail", rate: "rps" }, { link: "photos-album", op: "fail", rate: "rps" }],
      util: {},
      flags: [
        { at: "album", text: "Corrupted", level: "bad" },
        { at: "backup", text: "No backup to restore from", level: "bad" },
      ],
      chips: [{ id: "backups", label: "Backups you can restore", metric: "backups", format: "int", level: "bad" }],
      camera: { focus: ["users", "photos", "album", "backup"], phoneFocus: ["album", "backup"] },
      body: [
        "Suppose your app stores photos, and a parent keeps every picture of their children in it.",
        "The database is corrupted, and there is no backup to restore from.",
        "That is a real harm to a real person, not a bug report.",
        "Next, the second question: what happens as your app keeps growing?",
      ],
      callout: { kind: "key", text: "Even a dull app owes its users reliability." },
      changed: [{ sign: "+", text: "A photo album marked corrupted, and an empty backup" }],
    },
  ],
};

// The block the chapter tree takes (lane h wires it into chapter.ts). `covers` are lesson.md steps.
export const reliabilityBlock: SceneBlock = {
  scene: reliability,
  title: "Reliability",
  covers: ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"],
  // The value is whichever slider the step has: fleet size on the disks step, traffic on the failure step.
  metrics: (v: number): Metrics => ({ ...reliabilityMetrics, ...fleetMetrics(v), ...loadMetrics(v), ...cascadeMetrics(v) }),
};
