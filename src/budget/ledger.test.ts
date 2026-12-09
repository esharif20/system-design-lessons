import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { alertLog, ledger } from "@/src/db/schema";
import { createTestDb, insertUser } from "@/src/db/testing";
import type { Mailer } from "./alerts";
import { reserve, settle, spendMicros, withBudget, type LedgerDeps } from "./ledger";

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
  db = (await createTestDb()).db;
  await insertUser(db, "u1");
  await insertUser(db, "owner");
  const m = fakeMailer();
  sent = m.sent;
  deps = { db, mailer: m.mailer, now: () => NOW, limits };
});

const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof ApiFailure ? e.code : String(e)));

// Spend that happened earlier this month (not today), so the daily cap is out of the way.
async function seedMonthSpend(micros: number) {
  await db.insert(ledger).values({ id: `seed-${micros}`, userId: "u1", purpose: "review", model: "m", reservedMicros: micros, costMicros: micros, status: "settled", createdAt: new Date("2026-12-01T00:00:00Z") });
}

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
    expect(await codeOf(reserve(deps, { ...base, userId: "owner", owner: true, worstCaseMicros: 500_000 }))).toBe("ok");
    expect(await codeOf(reserve(deps, { ...base, worstCaseMicros: 1 }))).toBe("budget_exhausted");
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
    await reserve(jan, { ...base, userId: "owner", owner: true, worstCaseMicros: 600_000 });
    expect(sent).toEqual(["AI budget at 50% for 2026-12", "AI budget at 50% for 2027-01"]);
  });

  it("retries an alert whose email failed", async () => {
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
