// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { gbpMonth } from "@/src/contracts/money";
import { simulate } from "@/src/sim";
import { billFor } from "@/src/sim/bill";
import { Bill, byBox, lineText, unpricedLine } from "./Bill";

afterEach(cleanup);
const at = (slice: string) => {
  const s = loadScenario(`slice.${slice}.staff`);
  const graph = s.referenceSolutions.at(-1)!.graph;
  return { s, graph, labelOf: (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id };
};
const money = (t: string) => Number(t.replace(/[£,]/g, ""));

describe("the bill on the page", () => {
  it.each(listSlices().map((s) => s.id))("adds up as printed, and is what the cost check judges: %s", (id) => {
    const { s, graph, labelOf } = at(id.replace("slice.", ""));
    const tc = s.testCases[0];
    render(<Bill graph={graph} cases={[tc]} labelOf={labelOf} />);
    const check = tc.invariants.find((i) => i.kind === "monthly_cost_below")!;
    const judged = simulate(graph, tc, { maxRequests: 500 }).invariants.find((i) => i.id === check.id)!;
    expect(screen.getByLabelText("Monthly bill").textContent).toContain(`Monthly bill: ${gbpMonth(judged.actual)} of a budget of ${gbpMonth((check as { usd: number }).usd)}`);
    const rows = within(screen.getByRole("table", { hidden: true })).getAllByRole("row", { hidden: true }).slice(1);
    const cell = (name: string) => money(rows.find((r) => r.querySelector("th")!.textContent!.startsWith(name))!.querySelector("td")!.textContent!);
    const bill = billFor(graph, tc);
    const boxes = rows.slice(0, byBox(bill).length).map((r) => money(r.querySelector("td")!.textContent!));
    expect(boxes).toEqual([...boxes].sort((a, b) => b - a));
    const sum = boxes.reduce((a, b) => a + b, 0);
    // To the penny a line for the boxes, and for the cells that penny times their number.
    const slack = 0.005 * (boxes.length + 1);
    if (bill.cells > 1) {
      expect(Math.abs(sum - cell("One cell"))).toBeLessThanOrEqual(slack + 1e-6);
      expect(Math.abs(cell("One cell") * bill.cells - cell("All "))).toBeLessThanOrEqual(0.005 * (bill.cells + 1) + 1e-6);
    }
    expect(Math.abs((bill.cells > 1 ? cell("All ") : sum) + cell("Data sent") - cell("Total"))).toBeLessThanOrEqual(slack + 0.01);
    // The data's printed count times its printed price gives the figure beside it, within a fifth of a percent.
    const egress = rows.find((r) => r.textContent!.startsWith("Data sent"))!.textContent!.match(/([\d,.]+) GB at ([£\d,.]+)(p?)/)!;
    const each = money(egress[2]) / (egress[3] ? 100 : 1);
    expect(Math.abs((money(egress[1]) * each) / cell("Data sent") - 1)).toBeLessThan(0.002);
    // No profile id where a person reads.
    expect(document.body.textContent).not.toMatch(/[a-z]_[a-z]|\$|undefined|NaN/);
  });

  it("writes each line as count times price", () => {
    const line = { box: "b", unitGbp: 222.636, totalGbp: 667.908 };
    expect(lineText({ ...line, product: "i4i.xlarge", unit: "machine", count: 3 })).toBe("3 × i4i.xlarge at £222.64");
    expect(lineText({ ...line, product: "db.m7g.xlarge × 2 the size", unit: "machine", count: 1 })).toBe("1 × db.m7g.xlarge, 2 times the size, at £222.64");
    expect(lineText({ ...line, product: "Storage", unit: "GB", count: 300, unitGbp: 0.088889 })).toBe("300 GB of storage at 8.889p each");
    expect(lineText({ ...line, product: "s3 reads", unit: "million calls", count: 394.2, unitGbp: 0.32184, averagePerS: 150 })).toBe("394.2 million reads at 32.18p a million, 150 a second on average");
  });

  it("names the dearest box, and the dearest load where the cases cost different amounts", () => {
    const { s, graph, labelOf } = at("rate-limiter.runaway-client");
    render(<Bill graph={graph} cases={s.testCases} labelOf={labelOf} />);
    expect(screen.getByLabelText("Monthly bill").textContent).toContain(`This is the dearest load: ${s.testCases[1].label}`);
    cleanup();
    const ai = at("ai-assistant.model-bill");
    render(<Bill graph={ai.graph} cases={ai.s.testCases} labelOf={ai.labelOf} />);
    const text = screen.getByLabelText("Monthly bill").textContent!;
    expect(text).toMatch(/Large model is the dearest box, 8\d% of what the boxes cost\./);
    expect(text).not.toMatch(/dearest load|cells/);
  });

  it("says when it is over, from the case's own budget", () => {
    const { s, graph } = at("url-shortener.redirect-storm");
    const tc = { ...s.testCases[0], invariants: [{ id: "b", kind: "monthly_cost_below" as const, usd: 1305 }] };
    render(<Bill graph={graph} cases={[tc]} />);
    expect(screen.getByLabelText("Monthly bill").textContent).toContain(", over the budget of £1,000");
  });

  it("names the boxes it leaves out", () => {
    const { s, graph, labelOf } = at("url-shortener.redirect-storm");
    const g = { ...graph, nodes: graph.nodes.map((n) => (n.type === "app_server" ? { ...n, profile: "generic" } : n)) };
    render(<Bill graph={g} cases={[s.testCases[0]]} labelOf={labelOf} />);
    expect(screen.getByText(/^Not included: Redirect service, Create service use the generic profile/)).toBeTruthy();
    expect(unpricedLine(["App servers"])).toBe("Not included: App servers uses the generic profile, which has no price. Pick a named profile in the inspector to include it.");
  });
});
