import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { UNTRUSTED_RULE } from "./passage";
import { handleMcp, serveStdio } from "./mcp";
import type { Hit, RetrieveOpts, Retriever } from "./types";

const hit: Hit = { id: "demo.ch1.010", book: "demo", chapter: 1, section: "Describing Load", pageStart: 29, pageEnd: 30, text: "A synthetic passage.", score: 0.03, rank: 1 };
function fakeRetriever() {
  const calls: [string, RetrieveOpts][] = [];
  const r: Retriever = { retrieve: async (q, o) => (calls.push([q, o]), q === "nothing" ? [] : [hit]) };
  return { r, calls };
}

describe("MCP search_book", () => {
  it("initialises and lists the one tool", async () => {
    const { r } = fakeRetriever();
    expect(await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, r)).toMatchObject({
      id: 1,
      result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } },
    });
    const list = (await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, r)) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name)).toEqual(["search_book"]);
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, r)).toBeNull();
  });

  it("searches with the given book, chapter and k, and returns passages with ids and pages", async () => {
    const { r, calls } = fakeRetriever();
    const res = (await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_book", arguments: { query: "fan-out", book: "demo", chapter: 1, k: 50 } } }, r)) as {
      result: { content: { text: string }[]; structuredContent: { hits: Hit[] } };
    };
    expect(calls).toEqual([["fan-out", { book: "demo", chapter: 1, k: 20 }]]);
    expect(res.result.content[0].text).toBe(`${UNTRUSTED_RULE}\n\n<passage id="demo.ch1.010" chapter="1" section="Describing Load" pdf_pages="29-30">\nA synthetic passage.\n</passage>`);
    expect(res.result.structuredContent.hits).toEqual([hit]);
  });

  it("rejects missing arguments and unknown tools or methods", async () => {
    const { r } = fakeRetriever();
    expect(await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "search_book", arguments: { query: "x" } } }, r)).toMatchObject({ error: { code: -32602 } });
    expect(await handleMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "other" } }, r)).toMatchObject({ error: { code: -32602 } });
    expect(await handleMcp({ jsonrpc: "2.0", id: 6, method: "resources/list" }, r)).toMatchObject({ error: { code: -32601 } });
  });

  it("speaks newline-delimited JSON-RPC on stdio, one line per request", async () => {
    const { r } = fakeRetriever();
    const input = new PassThrough();
    const out: string[] = [];
    const done = serveStdio(r, input, (s) => void out.push(s));
    input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\nnot json\n');
    input.end();
    await done;
    expect(out.map((l) => JSON.parse(l))).toEqual([
      { jsonrpc: "2.0", id: 1, result: {} },
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } },
    ]);
  });
});
