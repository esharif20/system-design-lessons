import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openLocalDb } from "./local";
import { schema } from "./index";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("openLocalDb", () => {
  it("migrates a new data directory and keeps its rows when reopened", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "sdl-pglite-"));
    dirs.push(dir);
    const first = await openLocalDb(dir);
    await first.db.insert(schema.user).values({ id: "u1", name: "u1", email: "u1@example.test" });
    await first.client.close();

    const second = await openLocalDb(dir); // the migrations are already applied: nothing to redo
    expect(await second.db.select({ id: schema.user.id }).from(schema.user)).toEqual([{ id: "u1" }]);
    await second.client.close();
  }, 60_000);
});
