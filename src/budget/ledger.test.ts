import { eq } from "drizzle-orm";
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { alertLog, ledger } from "@/src/db/schema";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import type { Mailer } from "./alerts";
import { admitIngest, offlineMeter, recordIngest, reserve, settle, spendMicros, withBudget, type LedgerDeps } from "./ledger";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const NOW = new Date("2026-12-09T12:00:00Z");
const limits = { monthlyCapMicros: 1_000_000, dailyCapMicros: 400_000, alertThresholds: [50, 80, 100] };

function fakeMailer() {
  const sent: string[] = [];
  const mailer: Mailer = { send: async (m) => void sent.push(m.subject) };
  return { mailer, sent };
}

let db: Db;
let deps: LedgerDeps;
let sent: string[];
const base = { userId: "u1", owner: false, purpose: "review" as const, model: "claude-haiku-5-5" };

beforeEach(async () => {
  // Set up a local database and publish it only when ready: a hook that timed out under load keeps
  // running, and must not write into the next test's database through the shared variable.
  const fresh = (await createTestDb()).db;
  await insertUser(fresh, "u1");
  await insertUser(fresh, "owner");
  db = fresh;
  const m = fakeMailer();
  sent = m.sent;
  deps = { db, mailer: m.mailer, now: () => NOW, limits };
});

const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof ApiFailure ? e.code : String(e)));

// Spend that happened earlier this month (not today), so the daily cap is out of the way.
async function seedMonthSpend(micros: number, at = new Date("2026-12-01T00:00:00Z")) {
  await db.insert(ledger).values({ id: `seed-${micros}-${at.getTime()}`, userId: "u1", purpose: "review", model: "m", reservedMicros: micros, costMicros: micros, status: "settled", createdAt: at });
}

afterEach(() => vi.restoreAllMocks());

describe("reserve", () => {
  it("admits exactly as many of 20 concurrent reservations as fit under the daily cap", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => codeOf(reserve(deps, { ...base, worstCaseMicros: 30_000 }))));
    expect(results.filter((r) => r === "ok")).toHaveLength(13); // 13 x 30,000 = 390,000 <= 400,000
    expect(results.filter((r) => r === "global_cap")).toHaveLength(7);
    expect((await spendMicros(db, NOW)).day).toBe(390_000);
  });

  it("refuses the monthly cap with budget_exhausted before the daily cap", async () => {
    await seedMonthSpend(990_000);
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 20_000 }))).toBe("budget_exhausted");
  });

  it("lets the owner through at 100% and refuses everyone else", async () => {
    await seedMonthSpend(1_000_000);
    expect(await codeOf(reserve(deps, { ...base, userId: "owner", owner: true, worstCaseMicros: 300_000 }))).toBe("ok");
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 1 }))).toBe("budget_exhausted");
  });

  it("S7: holds the owner to the daily cap; the exemption is only at 100% of the month", async () => {
    expect(await codeOf(reserve(deps, { ...base, userId: "owner", owner: true, worstCaseMicros: 500_000 }))).toBe("global_cap");
  });

  it("S10/T1: reads totals and inserts under the advisory lock, in a READ COMMITTED transaction", async () => {
    // PGlite has one connection, so it cannot show the race; this checks the statements instead.
    const queries: string[] = [];
    const { db: logged } = await createTestDb({ logQuery: (q) => void queries.push(q.toLowerCase()) });
    await insertUser(logged, "u1");
    queries.length = 0;
    await reserve({ ...deps, db: logged }, { ...base, worstCaseMicros: 1 });
    const at = (needle: string) => queries.findIndex((q) => q.includes(needle));
    expect(at("isolation level read committed")).toBeGreaterThanOrEqual(0);
    expect(at("pg_advisory_xact_lock")).toBeGreaterThan(at("isolation level read committed"));
    expect(at("sum(")).toBeGreaterThan(at("pg_advisory_xact_lock"));
    expect(at('insert into "ledger"')).toBeGreaterThan(at("sum("));
  });

  it("S8: sweeps a reservation left unsettled for 10 minutes at its reserved amount, flagged", async () => {
    await db.insert(ledger).values({ id: "orphan", userId: "u1", purpose: "review", model: "m", reservedMicros: 300_000, createdAt: new Date(NOW.getTime() - 11 * 60_000) });
    await reserve(deps, { ...base, worstCaseMicros: 1 });
    const [row] = await db.select().from(ledger).where(eq(ledger.id, "orphan"));
    expect(row).toMatchObject({ status: "settled", costMicros: 300_000, usage: { orphaned: true } });
  });
});

describe("book ingest spend", () => {
  const who = { userId: "owner" };

  it("meters the owner's local searches in one settled row, kept out of the daily total", async () => {
    const meter = offlineMeter(deps, { userId: null, purpose: "search", model: "gemini-embedding-2-online" });
    for (const t of [10_000, 20_000, 30_000]) await meter.add({ inputTokens: t, outputTokens: 0 });
    const rows = await db.select().from(ledger);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: "search", status: "settled", costMicros: 12_000, usage: { calls: 3 } }); // 60k tokens at $0.20/1M = $0.012
    expect((await spendMicros(db, new Date())).day).toBe(0);
  });

  it("keeps metering after one failed write", async () => {
    let fail = true;
    const flaky = { ...deps, db: new Proxy(db, { get: (t, p) => (p === "insert" && fail ? ((fail = false), () => { throw new Error("transient"); }) : (Reflect.get(t, p) as Function).bind?.(t) ?? Reflect.get(t, p)) }) as Db };
    const meter = offlineMeter(flaky, { userId: null, purpose: "search", model: "gemini-embedding-2-online" });
    await expect(meter.add({ inputTokens: 10_000, outputTokens: 0 })).rejects.toThrow("transient");
    await meter.add({ inputTokens: 10_000, outputTokens: 0 });
    expect((await db.select().from(ledger))[0]).toMatchObject({ costMicros: 4_000, usage: { calls: 2 } });
  });

  it("admits an ingest past the daily cap, which its own --max-gbp replaces, and writes no row", async () => {
    expect(await codeOf(admitIngest(deps, { ...who, worstCaseMicros: 900_000 }))).toBe("ok"); // daily cap is 400,000
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("holds the owner's ingest to the monthly cap", async () => {
    await seedMonthSpend(500_000);
    expect(await codeOf(admitIngest(deps, { ...who, worstCaseMicros: 500_001 }))).toBe("budget_exhausted");
    expect(await codeOf(admitIngest(deps, { ...who, worstCaseMicros: 500_000 }))).toBe("ok");
  });

  it("records one settled row per model, priced at that model's rates, updated as spend grows", async () => {
    const haiku = await recordIngest(deps, { ...who, model: "claude-haiku-5-5", usage: [{ inputTokens: 1_000, outputTokens: 100 }] });
    expect(haiku.costMicros).toBe(150); // 1,000 x 0.1 + 100 x 0.5
    await recordIngest(deps, { ...who, id: haiku.id, model: "claude-haiku-5-5", usage: [{ inputTokens: 1_000, outputTokens: 100 }, { inputTokens: 2_000, outputTokens: 0 }] });
    await recordIngest(deps, { ...who, model: "gemini-embedding-2", usage: [{ inputTokens: 10_000, outputTokens: 0 }] });
    const rows = await db.select({ purpose: ledger.purpose, model: ledger.model, status: ledger.status, cost: ledger.costMicros }).from(ledger).orderBy(ledger.model);
    expect(rows).toEqual([
      { purpose: "ingest", model: "claude-haiku-5-5", status: "settled", cost: 350 },
      { purpose: "ingest", model: "gemini-embedding-2", status: "settled", cost: 1_000 }, // 10,000 x 0.1
    ]);
  });

  it("refuses to record a cost that is not a number", async () => {
    await expect(recordIngest(deps, { ...who, model: "gemini-embedding-2", usage: [{ inputTokens: Number.NaN, outputTokens: 0 }] })).rejects.toThrow(/not a number/);
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("records an eval run the same way, under its own purpose, outside today's total", async () => {
    await recordIngest(deps, { ...who, purpose: "eval", model: "gemini-3.1-flash-lite", usage: [{ inputTokens: 1_000_000, outputTokens: 0 }] });
    const [row] = await db.select().from(ledger);
    expect(row).toMatchObject({ purpose: "eval", status: "settled", costMicros: 250_000 });
    expect(await spendMicros(db, NOW)).toEqual({ month: 250_000, day: 0 });
  });

  it("counts in the month but leaves today's cap to the app", async () => {
    await recordIngest(deps, { ...who, model: "gemini-embedding-2", usage: [{ inputTokens: 9_000_000, outputTokens: 0 }] }); // 900,000 micros
    expect(await spendMicros(db, NOW)).toEqual({ month: 900_000, day: 0 });
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 100_001 }))).toBe("budget_exhausted"); // 1,000,000 cap
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 100_000 }))).toBe("ok");
  });
});

describe("settle", () => {
  it("replaces the reservation with the exact cost, releasing the difference", async () => {
    const { id } = await reserve(deps, { ...base, worstCaseMicros: 300_000 });
    expect((await spendMicros(db, NOW)).day).toBe(300_000);
    const { costMicros } = await settle(deps, id, { inputTokens: 1_000, outputTokens: 100 });
    expect(costMicros).toBe(150); // 1000 * 0.1 + 100 * 0.5
    expect((await spendMicros(db, NOW)).day).toBe(150);
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 390_000 }))).toBe("ok");
  });

  it("refuses to settle twice", async () => {
    const { id } = await reserve(deps, { ...base, worstCaseMicros: 10 });
    await settle(deps, id, null);
    await expect(settle(deps, id, null)).rejects.toThrow(/already settled/);
  });
});

describe("withBudget", () => {
  it("settles the tracked usage when the call fails after the model answered", async () => {
    await expect(
      withBudget(deps, { ...base, worstCaseMicros: 100_000 }, async (track) => {
        track({ inputTokens: 2_000, outputTokens: 0 });
        throw new Error("bad output");
      }),
    ).rejects.toThrow("bad output");
    const [row] = await db.select().from(ledger);
    expect(row).toMatchObject({ status: "settled", costMicros: 200 });
  });

  it("does not run the call when the reservation is refused", async () => {
    await seedMonthSpend(1_000_000);
    let ran = false;
    await expect(withBudget(deps, { ...base, worstCaseMicros: 1 }, async () => void (ran = true))).rejects.toBeInstanceOf(ApiFailure);
    expect(ran).toBe(false);
  });

  it("S1: settles a call that failed without reporting usage at the reserved amount, not 0", async () => {
    await expect(withBudget(deps, { ...base, worstCaseMicros: 100_000 }, async () => Promise.reject(new Error("timeout")))).rejects.toThrow("timeout");
    const [row] = await db.select().from(ledger);
    expect(row).toMatchObject({ status: "settled", costMicros: 100_000 });
  });

  it("S9: refuses usage reported after it has settled", async () => {
    let late: ((u: { inputTokens: number; outputTokens: number }) => void) | undefined;
    await withBudget(deps, { ...base, worstCaseMicros: 10 }, async (track) => {
      late = track;
      track({ inputTokens: 1, outputTokens: 1 });
    });
    expect(() => late!({ inputTokens: 1, outputTokens: 1 })).toThrow(/after settle/);
  });

  it("S3: returns the billed result when the alert log and the mailer both fail", async () => {
    await seedMonthSpend(600_000);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingInsert = new Proxy(db, {
      get: (t, k) =>
        k === "insert"
          ? (table: unknown) => {
              if (table === alertLog) throw new Error("db down");
              return t.insert(table as typeof ledger);
            }
          : Reflect.get(t, k),
    }) as Db;
    const mailer: Mailer = { send: async () => Promise.reject(new Error("mail down")) };
    const out = await withBudget({ ...deps, db: failingInsert, mailer }, { ...base, worstCaseMicros: 10 }, async (track) => {
      track({ inputTokens: 1, outputTokens: 1 });
      return "billed result";
    });
    expect(out).toBe("billed result");
  });

  it("S3: does not wait on a hung mailer past the alert timeout", async () => {
    await seedMonthSpend(600_000);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const hung: Mailer = { send: () => new Promise(() => {}) };
    const started = Date.now();
    const { id } = await reserve({ ...deps, mailer: hung, alertTimeoutMs: 50 }, { ...base, worstCaseMicros: 1 });
    expect(id).toBeTruthy();
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});

describe("alerts", () => {
  it("emails each threshold once a month, from the crossing request", async () => {
    await seedMonthSpend(450_000);
    await reserve(deps, { ...base, worstCaseMicros: 60_000 }); // 51%
    expect(sent).toEqual(["AI budget at 50% for 2026-12"]);
    await reserve(deps, { ...base, worstCaseMicros: 10_000 }); // 52%: nothing new
    expect(sent).toHaveLength(1);
    await seedMonthSpend(300_000); // 82%
    await Promise.all([reserve(deps, { ...base, worstCaseMicros: 1 }), reserve(deps, { ...base, worstCaseMicros: 1 })]);
    expect(sent).toEqual(["AI budget at 50% for 2026-12", "AI budget at 80% for 2026-12"]);
  });

  it("sends the 100% alert when a refusal switches the AI off", async () => {
    await seedMonthSpend(990_000);
    await codeOf(reserve(deps, { ...base, worstCaseMicros: 20_000 }));
    await codeOf(reserve(deps, { ...base, worstCaseMicros: 20_000 }));
    expect(sent.filter((s) => s.startsWith("AI budget used up"))).toHaveLength(1);
    expect(sent).toHaveLength(3); // 50, 80 and 100, once each
  });

  it("starts again in a new month", async () => {
    await seedMonthSpend(600_000);
    await reserve(deps, { ...base, worstCaseMicros: 1 });
    const jan = { ...deps, now: () => new Date("2027-01-02T00:00:00Z") };
    await seedMonthSpend(600_000, new Date("2027-01-01T00:00:00Z"));
    await reserve(jan, { ...base, worstCaseMicros: 1 });
    expect(sent).toEqual(["AI budget at 50% for 2026-12", "AI budget at 50% for 2027-01"]);
  });

  it("S4: does not send the used-up alert for one large refusal well below 100%", async () => {
    await seedMonthSpend(600_000);
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 450_000 }))).toBe("budget_exhausted");
    expect(sent.some((s) => s.startsWith("AI budget used up"))).toBe(false);
  });

  it("S6: says the figure includes open reservations", async () => {
    let text = "";
    await seedMonthSpend(600_000);
    await reserve({ ...deps, mailer: { send: async (m) => void (text = m.text) } }, { ...base, worstCaseMicros: 1 });
    expect(text).toMatch(/spent or reserved/i);
  });

  it("retries an alert whose email failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await seedMonthSpend(600_000);
    let fail = true;
    const flaky: Mailer = { send: async (m) => { if (fail) throw new Error("down"); sent.push(m.subject); } };
    await reserve({ ...deps, mailer: flaky }, { ...base, worstCaseMicros: 1 });
    expect(await db.select().from(alertLog).where(eq(alertLog.threshold, 50))).toHaveLength(0);
    fail = false;
    await reserve({ ...deps, mailer: flaky }, { ...base, worstCaseMicros: 1 });
    expect(sent).toEqual(["AI budget at 50% for 2026-12"]);
  });
});
