// Every lab problem's designs, run in real Postgres: each approach meets exactly its stated
// expectations, each wrong design fails exactly the checks it claims, and each design is recognised
// as itself. Counts and plan steps only, so the results are the same on every machine.
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LAB_CASE } from "@/src/contracts";
import { loadProblems } from "@/src/problems/load";
import type { LsmSettings } from "@/src/contracts";
import { checkLab, classifyLab, queryFor } from "./grade";
import { runLsm, type LsmCounters } from "./lsm";
import { checkLsm, classifyLsm, configOf, workloadOf } from "./lsmGrade";
import { explain, setIndexes, setupTable } from "./pg";

const all = loadProblems().filter((p) => p.grading === "lab");
const problems = all.filter((p) => p.lab?.pg);
const lsmProblems = all.filter((p) => p.lab?.lsm);

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
}, 30_000);
afterAll(() => db.close());

it("has the P6 lab problems", () => {
  expect(problems.map((p) => p.id).sort()).toEqual(["daily-store-dashboard", "range-scan", "size-the-btree", "which-index-holds-the-row"]);
  expect(lsmProblems.map((p) => p.id).sort()).toEqual(["absent-keys", "compaction-tail", "write-heavy-ingest"]);
});

// The LSM problems: each design's settings run through the engine on the problem's seeded workload.
for (const p of lsmProblems) {
  describe(p.id, () => {
    const run = (chosen: LsmSettings) => {
      const k = runLsm(configOf(p, chosen), workloadOf(p)).counters;
      return { k, failed: checkLsm(p.labChecks, k).filter((v) => !v.passed).map((v) => v.id) };
    };
    const why = (k: LsmCounters) => `write amp ${k.writeAmp.toFixed(2)}, absent reads ${k.absentReadAmp.toFixed(3)}, space ${k.spaceAmp.toFixed(2)}, debt ${k.debtBytes}, runs ${k.runs}, filters ${k.bloomBytes} B`;
    for (const a of p.approaches) {
      it(`approach ${a.id} meets its expectations`, () => {
        const { k, failed } = run(a.lab!.lsm!);
        const want = a.expect.find((x) => x.testCase === LAB_CASE)!;
        for (const id of want.pass) expect(failed, `${id} should pass: ${why(k)}`).not.toContain(id);
        for (const id of want.fail) expect(failed, `${id} should fail: ${why(k)}`).toContain(id);
        expect(classifyLsm(p, a.lab!.lsm!).match).toEqual({ kind: "approach", id: a.id });
      }, 30_000);
    }
    for (const w of p.wrong) {
      it(`wrong design ${w.id} fails exactly what it claims`, () => {
        const { k, failed } = run(w.lab!.lsm!);
        for (const c of w.claims) if (c.kind === "fails") expect(failed.sort(), why(k)).toEqual([...c.invariants].sort());
        expect(classifyLsm(p, w.lab!.lsm!).match).toEqual({ kind: "wrong", id: w.id });
      }, 30_000);
    }
    it("starts from a design that does not pass", () => {
      expect(run({}).failed.length).toBeGreaterThan(0);
    }, 30_000);
  });
}

for (const p of problems) {
  describe(p.id, () => {
    beforeAll(() => setupTable(db, p.lab!.pg!.table, p.lab!.pg!.rows), 60_000);
    const run = async (indexes: string[]) => {
      await setIndexes(db, p.lab!.pg!.table, indexes);
      const e = await explain(db, queryFor(p, indexes));
      return { e, failed: checkLab(p.labChecks, e).filter((v) => !v.passed).map((v) => v.id) };
    };

    for (const a of p.approaches) {
      it(`approach ${a.id} meets its expectations`, async () => {
        const { e, failed } = await run(a.lab!.indexes);
        const want = a.expect.find((x) => x.testCase === LAB_CASE)!;
        const why = `${e.nodes.join(" > ")}, ${e.rowsRead} rows read, ${e.pages} pages`;
        for (const id of want.pass) expect(failed, `${id} should pass: ${why}`).not.toContain(id);
        for (const id of want.fail) expect(failed, `${id} should fail: ${why}`).toContain(id);
        expect(classifyLab(p, a.lab!.indexes).match).toEqual({ kind: "approach", id: a.id });
      }, 30_000);
    }

    for (const w of p.wrong) {
      it(`wrong design ${w.id} fails exactly what it claims`, async () => {
        const { e, failed } = await run(w.lab!.indexes);
        for (const c of w.claims) if (c.kind === "fails") expect(failed.sort(), `${e.nodes.join(" > ")}, ${e.rowsRead} rows read, ${e.pages} pages`).toEqual([...c.invariants].sort());
        expect(classifyLab(p, w.lab!.indexes).match).toEqual({ kind: "wrong", id: w.id });
      }, 30_000);
    }
  });
}
