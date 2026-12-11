// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPlan } from "@/src/labs/pg";
import type { PgReply, PgRequest } from "@/src/labs/pg.worker";
import { PgLab } from "./PgLab";

const INDEX = "CREATE INDEX orders_customer_id ON orders (customer_id)";
const seq = readPlan({ "Node Type": "Seq Scan", "Relation Name": "orders", "Actual Rows": 20, "Actual Loops": 1, "Rows Removed by Filter": 199_980, "Shared Hit Blocks": 1_870, Filter: "(customer_id = 42)" }, 14);
const idx = readPlan({ "Node Type": "Index Scan", "Index Name": "orders_customer_id", "Actual Rows": 20, "Actual Loops": 1, "Shared Hit Blocks": 22, "Index Cond": "(customer_id = 42)" }, 0.1);

const sent: PgRequest[] = [];
class FakeWorker {
  static created = 0;
  onmessage: ((e: MessageEvent<PgReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeWorker.created++;
  }
  postMessage(m: PgRequest) {
    sent.push(m);
    const reply: PgReply = m.type === "open" ? { id: m.id, type: "ready", loadMs: 1100, setupMs: 600 } : { id: m.id, type: "plan", explained: m.indexes.length ? idx : seq, indexMs: 100 };
    setTimeout(() => this.onmessage?.({ data: reply } as MessageEvent<PgReply>));
  }
  terminate() {}
}

beforeEach(() => {
  sent.length = 0;
  FakeWorker.created = 0;
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("loads on click, shows the plan with rows and pages, and runs again when an index is added", async () => {
  render(<PgLab lab={{ table: "orders", rows: 200_000, query: "SELECT id, total_pence FROM orders WHERE customer_id = 42", indexes: [INDEX] }} />);
  expect(FakeWorker.created).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: /Load Postgres \(about 4 MB download\)/ }));
  await screen.findByText("Seq Scan");
  const stats = () => within(screen.getAllByRole("definition")[0].closest("dl")!);
  expect(stats().getByText("200,000")).toBeTruthy();
  expect(stats().getByText("1,870")).toBeTruthy();

  const toggle = screen.getByRole("button", { name: INDEX });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  await screen.findByText("Index Scan");
  expect(sent.at(-1)).toMatchObject({ type: "run", table: "orders", indexes: [INDEX] });
  await waitFor(() => expect(stats().getByText("22")).toBeTruthy());
  expect(await screen.findByRole("table", { name: "Your last runs" }, { timeout: 3000 })).toBeTruthy();
});

it("adds only an index of the learner's own on the lab's table", async () => {
  render(<PgLab custom lab={{ table: "orders", rows: 1000, query: "SELECT id FROM orders WHERE customer_id = 1", indexes: [] }} />);
  fireEvent.click(screen.getByRole("button", { name: /Load Postgres/ }));
  const box = await screen.findByLabelText("Or write your own");
  fireEvent.change(box, { target: { value: "DROP TABLE orders" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  expect(screen.getByText(/One CREATE INDEX on orders/)).toBeTruthy();
  fireEvent.change(box, { target: { value: "CREATE INDEX mine ON orders (customer_id);" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ type: "run", indexes: ["CREATE INDEX mine ON orders (customer_id)"] }));
});

it("guided: asks how many rows first, then says what Postgres read in words", async () => {
  render(<PgLab guided lab={{ table: "orders", rows: 200_000, query: "SELECT id, total_pence FROM orders WHERE customer_id = 42", indexes: [INDEX] }} />);
  expect(screen.getByText(/how many rows will Postgres read\?/)).toBeTruthy();
  expect(FakeWorker.created).toBe(0);
  fireEvent.click(screen.getByRole("radio", { name: "Every row: all 200,000" }));
  fireEvent.click(screen.getByRole("button", { name: /Load Postgres and run/ }));
  await screen.findByText("Postgres read every one of the 200,000 rows to return 20: the whole table.");
  expect(screen.getByText(/Your guess was right\./)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Seq Scan" })).toBeTruthy();
});
