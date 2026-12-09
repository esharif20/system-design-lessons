// GH-39: Ask the book is off in production (owner, ADR 0008 amendment). The route answers 404 before
// it reads a session, builds a retriever or calls a model; the page calls notFound().
import { afterEach, describe, expect, it, vi } from "vitest";
import { askEnabled } from "@/src/rag/enabled";

const serverAskCtx = vi.fn(() => { throw new Error("must not build the ask context in production"); });
vi.mock("@/src/rag/server", () => ({ serverAskCtx }));
const notFound = vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); });
vi.mock("next/navigation", () => ({ notFound }));

afterEach(() => vi.unstubAllEnvs());

describe("Ask the book in production", () => {
  it("is enabled everywhere but production", () => {
    expect(askEnabled({ NODE_ENV: "production" })).toBe(false);
    for (const NODE_ENV of ["development", "test", undefined]) expect(askEnabled({ NODE_ENV })).toBe(true);
  });

  it("/api/ask answers 404 without building its context", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { POST } = await import("./route");
    const res = await POST(new Request("http://test/api/ask", { method: "POST", body: JSON.stringify({ question: "What is a fault?" }) }));
    expect(res.status).toBe(404);
    expect(serverAskCtx).not.toHaveBeenCalled();
  });

  it("/ask is not found", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { default: AskPage } = await import("@/app/ask/page");
    expect(() => AskPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
