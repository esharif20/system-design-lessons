// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim/des";
import { applyPatch } from "@/src/slices/patch";
import { CallIt } from "./CallIt";
import { CALLS_KEY, type Call } from "./ledger";

const s = loadScenario("slice.url-shortener.redirect-storm.mid");
const PROBLEM = "slice.url-shortener.redirect-storm";
const cached = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const card = (graph: DesignGraph, green = true) => <CallIt graph={graph} green={green} cases={s.testCases} shift={s.shift!} problemId={PROBLEM} variant={1} labelOf={(id) => `Box ${id}`} run={run} />;
const kept = (): Call[] => JSON.parse(window.localStorage.getItem(CALLS_KEY) ?? "[]");
const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
const queued = (g: DesignGraph) => {
  const p = applyPatch(g, [{ op: "add", nodeType: "queue", between: ["app_server", "database"], ops: ["create"], profile: "kafka", params: {} }], s.testCases);
  if (!p.ok) throw new Error(p.why);
  return p.graph;
};
const sharded = (g: DesignGraph): DesignGraph => set(g, "db", { shards: 2 });
const times = () => screen.getByLabelText("How many times this load breaks it?") as HTMLInputElement;
const first = () => screen.getByLabelText("What goes first?") as HTMLSelectElement;

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("breaking point", () => {
  const call = (x: string, part: string) => {
    fireEvent.change(times(), { target: { value: x } });
    fireEvent.change(first(), { target: { value: part } });
    fireEvent.click(screen.getByRole("button", { name: "Lock it in and run" }));
  };

  it("locks the call on commit, shows predicted beside actual, and records both halves", async () => {
    const view = render(card(cached));
    expect(screen.getByRole("button", { name: "Lock it in and run" })).toHaveProperty("disabled", true);
    call("2", "db");
    // Locked at once, before any result.
    expect(times().matches(":disabled")).toBe(true);
    expect(first().matches(":disabled")).toBe(true);
    expect(screen.queryByRole("button", { name: "Lock it in and run" })).toBeNull();
    expect(kept()).toEqual([]);

    await waitFor(() => expect(screen.getByText(/^It broke at/).textContent).toBe("It broke at ×1.3"));
    expect(screen.getByText(/^You said/).textContent).toMatch(/You said ×2, which scores 38%\. Box app can't keep up: work arrives faster than it finishes, in “.+”\. Left running, the wait only grows\./);
    expect(screen.getByText("Wrong part.").parentElement!.textContent).toMatch(/Box app went first, \d+% busy\. You said Box db\./);
    expect(screen.getByText(/^Your call/, { selector: "span" }).textContent).toBe("Your call ×2");
    expect(screen.getByText(/^Over 100% busy/, { selector: "span" }).textContent).toBe("Over 100% busy ×1.3");
    expect(times().matches(":disabled")).toBe(true);
    expect(times().value).toBe("2");

    expect(kept()).toMatchObject([
      { kind: "breaking_point", problemId: PROBLEM, variant: 1, seed: 1, predicted: 2, actual: 1.3 },
      { kind: "first_to_fail", predicted: "db", actual: "app", score: 0 },
    ]);
    expect(screen.getByText(/You overestimate capacity by about 54%/)).toBeTruthy();

    // The answer is out for this board, so only a changed one takes a new call.
    expect(screen.queryByRole("button", { name: "Call the changed board" })).toBeNull();
    view.rerender(card(set(cached, "app", { instances: 7 })));
    fireEvent.click(screen.getByRole("button", { name: "Call the changed board" }));
    expect(times().value).toBe("");
    expect(times().matches(":disabled")).toBe(false);
  }, 60_000);

  it("says a part is over 100% busy when no check failed, and marks the chart as that (GH-113)", async () => {
    const t = loadScenario("slice.ticketing.event-page.mid");
    const room = t.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    render(<CallIt graph={room} green cases={t.testCases} shift={s.shift!} problemId="slice.ticketing.event-page" variant={1} labelOf={(id) => `Box ${id}`} run={run} />);
    call("4", "app");
    await waitFor(() => expect(screen.getByText("Right part.")).toBeTruthy(), { timeout: 30_000 });
    expect(screen.getByText(/^You said/).textContent).toMatch(/Box app can't keep up: work arrives faster than it finishes, in “.+”\. Left running, the wait only grows\.$/);
    expect(screen.getByText(/^Over 100% busy/, { selector: "span" })).toBeTruthy();
    expect(screen.getByText(/ends before the backlog shows/)).toBeTruthy();
  }, 60_000);

  it("marks a break on the backlog as that, not as the p99 line (GH-113)", async () => {
    const r = loadScenario("slice.ride-hailing.stadium-requests.mid");
    // With room in front: as drawn, the gateway fills in the same step, when everyone taps again.
    const roomy = ["gw", "app", "loc"].reduce((g, id) => set(g, id, { instances: 32 }), r.referenceSolutions.find((x) => x.id === "full-design")!.graph);
    render(<CallIt graph={roomy} green cases={r.testCases} shift={r.shift!} problemId="slice.ride-hailing.stadium-requests" variant={1} labelOf={(id) => `Box ${id}`} run={run} />);
    call("3", "db");
    await waitFor(() => expect(screen.getByText("Right part.")).toBeTruthy(), { timeout: 30_000 });
    expect(screen.getByText(/^You said/).textContent).toMatch(/The first check to fail was “Queue lag p99 under 60000 ms”, in “.+”, judged over the full load\.$/);
    expect(screen.getByText(/^Backlog too long/, { selector: "span" })).toBeTruthy();
    expect(screen.queryByText(/^Broke /, { selector: "span" })).toBeNull();
    expect(screen.getByText(/ends before the backlog shows/)).toBeTruthy();
  }, 60_000);

  it("takes no call out of range, or on a board that has not held", () => {
    const view = render(card(cached));
    fireEvent.change(first(), { target: { value: "app" } });
    fireEvent.change(times(), { target: { value: "21" } });
    expect(screen.getByRole("button", { name: "Lock it in and run" })).toHaveProperty("disabled", true);
    view.rerender(card(cached, false));
    expect(times().matches(":disabled")).toBe(true);
    expect(screen.getByText(/A call needs a design that holds/)).toBeTruthy();
  });

  it("offers a queue as the first to fail, whether or not a check judges its lag", () => {
    const options = () => [...first().options].map((o) => o.value);
    const view = render(card(queued(cached)));
    expect(options()).toContain("app");
    expect(options()).toContain("b_queue");
    expect(options()).not.toContain("client");
    const lagged = s.testCases.map((tc) => ({ ...tc, invariants: [...tc.invariants, { id: "lag", kind: "queue_lag_below" as const, ms: 100 }] }));
    view.rerender(<CallIt graph={queued(cached)} green cases={lagged} shift={s.shift!} problemId={PROBLEM} variant={1} labelOf={(id) => id} run={run} />);
    expect(options()).toContain("b_queue");
  });

  it("writes each call once under Strict Mode", async () => {
    render(<StrictMode>{card(cached)}</StrictMode>);
    call("2", "db");
    await waitFor(() => expect(screen.getByText(/^It broke at/)).toBeTruthy());
    expect(kept().map((c) => c.kind)).toEqual(["breaking_point", "first_to_fail"]);
  }, 60_000);

  it("unlocks and records nothing when the run itself fails", async () => {
    render(<CallIt graph={cached} green cases={s.testCases} shift={s.shift!} problemId={PROBLEM} variant={1} labelOf={(id) => id} run={() => Promise.reject(new Error("The simulator stopped unexpectedly."))} />);
    call("2", "app");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The simulator stopped unexpectedly."));
    expect(times().matches(":disabled")).toBe(false);
    expect(kept()).toEqual([]);
  });
});

describe("smallest fix", () => {
  const start = () => {
    const view = render(card(cached));
    fireEvent.click(screen.getByRole("button", { name: "Smallest fix" }));
    expect(screen.getByText(/Create goes from/).textContent).toMatch(/from 400 to 4,000 a second/);
    fireEvent.click(screen.getByRole("button", { name: "Start from this board" }));
    return view;
  };

  it("rejects a fix that breaks the original case, then scores one that holds both and names the extras", async () => {
    const view = start();
    view.rerender(card(set(sharded(cached), "app", { instances: 2 }), false));
    fireEvent.click(screen.getByRole("button", { name: "Commit this fix" }));
    await waitFor(() => expect(screen.getByText("Rejected: it breaks the original load.")).toBeTruthy());
    expect(kept()).toMatchObject([{ kind: "smallest_fix", predicted: 2, actual: 1, score: 0 }]); // a miss counts
    expect(screen.getByRole("button", { name: "Commit this fix" })).toHaveProperty("disabled", true); // the same board again

    view.rerender(card(set(sharded(cached), "lb", { instances: 1 }), false));
    fireEvent.click(screen.getByRole("button", { name: "Commit this fix" }));
    await waitFor(() => expect(screen.getByText(/^It holds with/).textContent).toBe("It holds with 2 changes"));
    expect(screen.getByText(/^The reference fix needs/).textContent).toBe("The reference fix needs 1, so yours scores 50%.");
    expect(screen.getByText(/^Extra: Box lb: instances 2 to 1\. It still holds without that one\.$/)).toBeTruthy();
    expect(kept()).toMatchObject([{ score: 0 }, { kind: "smallest_fix", predicted: 2, actual: 1, score: 0.5 }]);
    expect(screen.queryByRole("button", { name: "Commit this fix" })).toBeNull();
    expect(screen.getAllByText(/so far, scoring/).at(-1)!.textContent).toMatch(/^2 calls so far, scoring 25% on average\.$/);
  }, 60_000);

  it("says when the shifted load still fails", async () => {
    start();
    fireEvent.click(screen.getByRole("button", { name: "Commit this fix" }));
    await waitFor(() => expect(screen.getByText("Not fixed yet.").parentElement!.textContent).toMatch(/“Redirect: p99 under 20 ms”.* “New links arrive ten times as fast”\./));
    expect(kept()).toMatchObject([{ kind: "smallest_fix", score: 0 }]);
    expect(screen.getAllByText(/so far, scoring/).at(-1)!.textContent).toMatch(/^1 call so far, scoring 0% on average\.$/);
  }, 60_000);
});

describe("a budget that moves with the load (GH-124)", () => {
  it("says why, once the load has gone up, and for the shift", async () => {
    render(card(cached));
    expect(screen.getAllByText(/because data out grows with traffic/)).toHaveLength(1); // the shift's, before any call
    fireEvent.change(times(), { target: { value: "2" } });
    fireEvent.change(first(), { target: { value: "app" } });
    fireEvent.click(screen.getByRole("button", { name: "Lock it in and run" }));
    await waitFor(() => expect(screen.getAllByText(/because data out grows with traffic/)).toHaveLength(2), { timeout: 30_000 });
    expect(document.querySelector("[data-budget]")!.textContent).toMatch(/^At that load the budget is £[\d,]+ a month, not £[\d,]+, because data out grows with traffic\.$/);
  }, 60_000);
  it("says nothing where no case has a budget", () => {
    render(<CallIt graph={cached} green cases={s.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }))} shift={s.shift!} problemId={PROBLEM} variant={1} labelOf={(id) => id} run={run} />);
    expect(document.querySelector("[data-budget]")).toBeNull();
  });
});

describe("a case that bursts, and a bill", () => {
  it("states the shift at the burst's rate", () => {
    const n = loadScenario("slice.notifications.sale-email.mid");
    render(<CallIt graph={n.referenceSolutions.at(-1)!.graph} green cases={n.testCases} shift={n.shift!} problemId="slice.notifications.sale-email" variant={1} labelOf={(id) => id} run={run} />);
    const burst = n.testCases[0].schedule![0].rps;
    const [from, to] = [burst, burst * n.shift!.factor].map((x) => Math.round(x).toLocaleString("en-GB"));
    expect(screen.getByText(/Send goes from/).textContent).toContain(`from ${from} to ${to} a second at the busiest moment.`);
  });
  const a = loadScenario("slice.ai-assistant.model-bill.mid");
  const bot = a.referenceSolutions.at(-1)!.graph;
  const callBill = async (said: string) => {
    render(<CallIt graph={bot} green cases={a.testCases} shift={a.shift!} problemId="slice.ai-assistant.model-bill" variant={1} labelOf={(id) => `Box ${id}`} run={run} />);
    fireEvent.change(times(), { target: { value: "2" } });
    fireEvent.change(first(), { target: { value: [...first().options].find((o) => o.text === said)!.value } });
    fireEvent.click(screen.getByRole("button", { name: "Lock it in and run" }));
    await waitFor(() => expect(screen.getByText(/^It broke at/)).toBeTruthy(), { timeout: 30_000 });
    return kept().find((c) => c.kind === "first_to_fail")!;
  };
  it("marks the monthly bill right when it is what goes first", async () => {
    expect((await callBill("The monthly bill")).score).toBe(1);
    expect(screen.getByText("Right.").parentElement!.textContent).toBe("Right. The monthly bill went over its limit first.");
  }, 60_000);
  it("marks a part wrong when the bill goes first", async () => {
    expect((await callBill("Box small")).score).toBe(0);
    expect(screen.getByText("Wrong.").parentElement!.textContent).toBe("Wrong. The monthly bill went over its limit first. You said Box small.");
  }, 60_000);
  it("marks the bill wrong when a part goes first, and offers it only where a check is about cost", async () => {
    const view = render(card(cached));
    fireEvent.change(times(), { target: { value: "2" } });
    fireEvent.change(first(), { target: { value: [...first().options].find((o) => o.text === "The monthly bill")!.value } });
    fireEvent.click(screen.getByRole("button", { name: "Lock it in and run" }));
    await waitFor(() => expect(screen.getByText("Wrong part.").parentElement!.textContent).toMatch(/Box app went first, \d+% busy\. You said the monthly bill\./), { timeout: 30_000 });
    view.unmount();
    render(<CallIt graph={cached} green cases={s.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }))} shift={s.shift!} problemId={PROBLEM} variant={1} labelOf={(id) => id} run={run} />);
    expect([...first().options].map((o) => o.text)).not.toContain("The monthly bill");
  }, 60_000);
});

describe("workers with no partition to read", () => {
  const n = loadScenario("slice.notifications.sale-email.mid");
  const full = n.referenceSolutions.at(-1)!.graph;
  const { partitions } = full.nodes.find((x) => x.id === "bulk")!.params as { partitions: number };
  const unpriced = n.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") })); // spare workers can also break the budget
  const on = (graph: DesignGraph) => <CallIt graph={graph} green cases={unpriced} shift={n.shift!} problemId="slice.notifications.sale-email" variant={1} labelOf={(id) => id} run={run} />;
  const commit = async (graph: DesignGraph, verdict: RegExp) => {
    const view = render(on(full));
    fireEvent.click(screen.getByRole("button", { name: "Smallest fix" }));
    fireEvent.click(screen.getByRole("button", { name: "Start from this board" }));
    view.rerender(on(graph));
    fireEvent.click(screen.getByRole("button", { name: "Commit this fix" }));
    await waitFor(() => expect(screen.getByText(verdict)).toBeTruthy(), { timeout: 60_000 });
  };
  it("says how many sit idle, on a fix that fails and on one that holds", async () => {
    await commit(set(full, "sender", { instances: partitions + 3 }), /^Not fixed yet|^Rejected/);
    expect(screen.getByText(/no partition to read/).textContent).toBe("3 of these workers have no partition to read, so they sit idle.");
    cleanup();
    await commit(set(set(full, "bulk", { partitions: partitions + 1 }), "sender", { instances: partitions + 2 }), /^It holds with/);
    expect(screen.getByText(/no partition to read/).textContent).toBe("1 of these workers has no partition to read, so it sits idle.");
  }, 120_000);
  it("says nothing when every worker has one", async () => {
    await commit(set(full, "bulk", { partitions: partitions + 1 }), /^It holds with/);
    expect(screen.queryByText(/no partition to read/)).toBeNull();
  }, 120_000);
});
