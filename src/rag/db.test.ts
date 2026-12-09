import path from "node:path";
import { describe, expect, it } from "vitest";
import { ragPgliteDir } from "./db";

describe("ragPgliteDir", () => {
  it("defaults to .pglite-rag in the working directory, apart from the dev server's .pglite", () => {
    expect(ragPgliteDir({})).toBe(path.join(process.cwd(), ".pglite-rag"));
  });
  it("takes RAG_PGLITE_DIR", () => {
    expect(ragPgliteDir({ RAG_PGLITE_DIR: "/tmp/x" })).toBe("/tmp/x");
  });
});

describe("ragDb on the local index", () => {
  it("refuses to open the index another live process holds, and opens it once that lock is stale", async () => {
    const { mkdtempSync, writeFileSync, existsSync } = await import("node:fs");
    const os = await import("node:os");
    const { ragDb, closeRagDb } = await import("./db");
    const dir = path.join(mkdtempSync(path.join(os.tmpdir(), "sdm-ragdb-")), "idx");
    const saved = { url: process.env.DATABASE_URL, dir: process.env.RAG_PGLITE_DIR };
    delete process.env.DATABASE_URL;
    process.env.RAG_PGLITE_DIR = dir;
    try {
      writeFileSync(`${dir}.lock`, String(process.ppid)); // a live process that is not us
      await expect(ragDb()).rejects.toThrow(/book index is busy/);
      writeFileSync(`${dir}.lock`, "999999999"); // no such process
      await ragDb();
      expect(existsSync(`${dir}.lock`)).toBe(true);
      await closeRagDb();
      expect(existsSync(`${dir}.lock`)).toBe(false);
    } finally {
      if (saved.url !== undefined) process.env.DATABASE_URL = saved.url;
      if (saved.dir !== undefined) process.env.RAG_PGLITE_DIR = saved.dir;
      else delete process.env.RAG_PGLITE_DIR;
    }
  }, 30_000);
});
