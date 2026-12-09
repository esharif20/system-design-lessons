import { describe, expect, it } from "vitest";
import { citedPages, fileSearchClient } from "./fileSearch";

type Call = { url: string; method: string; headers: Record<string, string>; body?: unknown };

function fakeGemini() {
  const calls: Call[] = [];
  let polls = 0;
  const fake = (async (url: string, init: RequestInit = {}) => {
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ url, method: init.method ?? "GET", headers, body });
    if (url.endsWith("/v1beta/fileSearchStores")) return Response.json({ name: "fileSearchStores/s1" });
    if (url.endsWith("/upload/v1beta/files")) return new Response("{}", { headers: { "x-goog-upload-url": "https://upload.test/u1" } });
    if (url === "https://upload.test/u1") return Response.json({ file: { name: "files/f1" } });
    if (url.endsWith(":importFile")) return Response.json({ name: "fileSearchStores/s1/operations/o1" });
    if (url.endsWith("/operations/o1")) return Response.json(++polls < 2 ? { name: "fileSearchStores/s1/operations/o1" } : { name: "x", done: true });
    if (url.endsWith("/interactions"))
      return Response.json({
        steps: [
          { type: "file_search_result", call_id: "c" },
          { type: "model_output", content: [{ type: "text", text: "masked", annotations: [{ type: "file_citation", page_number: 31 }, { type: "file_citation", page_number: 29 }, { type: "file_citation", page_number: 31 }] }] },
        ],
        usage: { total_input_tokens: 1200, total_tool_use_tokens: 300, total_output_tokens: 80 },
      });
    if (init.method === "DELETE") return new Response("{}");
    return new Response("not found", { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch: fake, calls };
}

describe("File Search client", () => {
  it("creates a store, uploads and imports the PDF, asks without storing, and deletes both", async () => {
    const { fetch, calls } = fakeGemini();
    const fs = fileSearchClient({ apiKey: "k", fetch, sleep: async () => {} });
    const store = await fs.createStore("eval");
    const file = await fs.uploadPdf(new Uint8Array([1, 2, 3]), "book.pdf");
    await fs.importFile(store, file);
    const answer = await fs.ask(store, "how did twitter deliver timelines");
    await fs.deleteFile(file);
    await fs.deleteStore(store);

    expect(answer).toEqual({ pages: [31, 29], inputTokens: 1500, outputTokens: 80 });
    expect(calls.map((c) => `${c.method} ${c.url.replace("https://generativelanguage.googleapis.com", "")}`)).toEqual([
      "POST /v1beta/fileSearchStores",
      "POST /upload/v1beta/files",
      "POST https://upload.test/u1",
      "POST /v1beta/fileSearchStores/s1:importFile",
      "GET /v1beta/fileSearchStores/s1/operations/o1",
      "GET /v1beta/fileSearchStores/s1/operations/o1",
      "POST /v1beta/interactions",
      "DELETE /v1beta/files/f1",
      "DELETE /v1beta/fileSearchStores/s1?force=true",
    ]);
    const ask = calls.find((c) => c.url.endsWith("/interactions"))!;
    expect(ask.body).toMatchObject({ model: "gemini-3.1-flash-lite", store: false, tools: [{ type: "file_search", file_search_store_names: ["fileSearchStores/s1"], top_k: 10 }] });
    expect(calls.every((c) => c.headers["x-goog-api-key"] === "k")).toBe(true);
    expect(calls.find((c) => c.url.endsWith("/upload/v1beta/files"))!.headers["x-goog-upload-header-content-length"]).toBe("3");
  });

  it("fails with the HTTP status only", async () => {
    const fs = fileSearchClient({ apiKey: "k", fetch: (async () => new Response("passage text", { status: 500 })) as typeof fetch });
    await expect(fs.ask("fileSearchStores/s1", "q")).rejects.toThrow(/^File Search interaction: HTTP 500$/);
  });

  it("reads cited pages from model output only, in first-cited order", () => {
    expect(citedPages({ steps: [{ type: "model_output", content: [{ annotations: [{ type: "file_citation", page_number: 3 }, { type: "file_citation" }, { type: "url_citation", page_number: 9 }] }] }] })).toEqual([3]);
    expect(citedPages({})).toEqual([]);
  });
});
