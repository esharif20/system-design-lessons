import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { MIGRATIONS, migrateNeon } from "./migrate";

describe("db:migrate", () => {
  it("refuses to run without DATABASE_URL and says which env file to pass", async () => {
    await expect(migrateNeon(undefined)).rejects.toThrow(/DATABASE_URL is not set.*--env-file/);
  });

  it("reads the repo's drizzle/ folder, including the vector extension migration", () => {
    expect(existsSync(`${MIGRATIONS}/meta/_journal.json`)).toBe(true);
    expect(readdirSync(MIGRATIONS).some((f) => f.startsWith("0004_"))).toBe(true);
  });
});
