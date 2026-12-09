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
