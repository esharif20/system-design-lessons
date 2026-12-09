import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { safeError } from "./errors";

describe("safeError", () => {
  it("names a failed query and its code, never the SQL or its parameters", () => {
    const cause = Object.assign(new Error("connection lost"), { code: "57P01" });
    const e = new DrizzleQueryError('insert into "book_chunk" values ($1)', ["a passage from the book"], cause);
    expect(safeError(e)).toBe("database query failed (57P01)");
    expect(safeError(new DrizzleQueryError("select 1", ["x"]))).toBe("database query failed");
  });

  it("keeps the first line of other errors, at most 200 characters", () => {
    expect(safeError(new Error("GEMINI_API_KEY is not set\nsecond line"))).toBe("GEMINI_API_KEY is not set");
    expect(safeError(new Error("x".repeat(500)))).toHaveLength(200);
    expect(safeError("plain")).toBe("error");
  });

  it("hides a query error wrapped as another error's cause", () => {
    const e = new Error("Failed query: select\nparams: secret text");
    expect(safeError(e)).toBe("database query failed");
  });
});

describe("the CLI on a failed query", () => {
  it("prints no parameters", async () => {
    const { main } = await import("./cli");
    const printed: string[] = [];
    const db = { select: () => { throw new DrizzleQueryError("select", ["book text here"]); } };
    const code = await main(["ask", "q", "--book", "ddia-1e", "--mode", "keyword"], {
      db: db as never,
      print: (l) => void printed.push(l),
      ingestDeps: () => { throw new Error("unused"); },
      retriever: () => ({ retrieve: async () => { throw new DrizzleQueryError("select", ["book text here"]); } }),
    });
    expect(code).toBe(1);
    expect(printed.join("\n")).not.toContain("book text here");
  });
});
