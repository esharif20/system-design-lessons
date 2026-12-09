// Gemini File Search, the managed baseline for the retrieval evals (ADR 0006, GH-32), over REST:
// create a store, upload the PDF through the Files API, import it, ask each question through the
// Interactions API, then delete the file and the store. Interactions are sent with store: false so
// Google keeps no copy of the passages it retrieved. Errors carry HTTP statuses only.
//
// The Interactions response does not list the retrieved chunks, only the pages the answer cites, so
// this arm is ranked by cited pages in order of first citation. That is a looser measure than our
// retriever's ranked chunks; REPORT.md says so.

const BASE = "https://generativelanguage.googleapis.com";
const API_REVISION = "2026-05-20";
export const FILE_SEARCH_MODEL = "gemini-3.1-flash-lite";
export const FILE_SEARCH_INDEX_MODEL = "gemini-embedding-001"; // File Search's default text embedder
export const FILE_SEARCH_TOP_K = 10;

type Deps = { apiKey: string; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; pollMs?: number; timeoutMs?: number };
export type FileSearchAnswer = { pages: number[]; inputTokens: number; outputTokens: number };

type Annotation = { type?: string; page_number?: number };
type Step = { type?: string; content?: { type?: string; annotations?: Annotation[] }[] };

// Pages cited by an interaction's answer, in order of first citation.
export function citedPages(interaction: { steps?: Step[] }): number[] {
  const pages: number[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content ?? []) {
      for (const a of block.annotations ?? []) {
        if (a.type === "file_citation" && typeof a.page_number === "number" && !pages.includes(a.page_number)) pages.push(a.page_number);
      }
    }
  }
  return pages;
}

export function fileSearchClient(deps: Deps) {
  const f = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const key = { "x-goog-api-key": deps.apiKey };
  const json = { ...key, "content-type": "application/json" };

  async function call(what: string, url: string, init: RequestInit = {}): Promise<Response> {
    const res = await f(url, init);
    if (!res.ok) throw new Error(`File Search ${what}: HTTP ${res.status}`);
    return res;
  }

  return {
    async createStore(displayName: string): Promise<string> {
      const res = await call("create store", `${BASE}/v1beta/fileSearchStores`, { method: "POST", headers: json, body: JSON.stringify({ displayName }) });
      const name = ((await res.json()) as { name?: string }).name;
      if (!name) throw new Error("File Search create store: no name");
      return name;
    },

    // Resumable upload through the Files API, so the file has a name we can delete afterwards.
    async uploadPdf(bytes: Uint8Array, displayName: string): Promise<string> {
      const start = await call("upload start", `${BASE}/upload/v1beta/files`, {
        method: "POST",
        headers: {
          ...json,
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
          "X-Goog-Upload-Header-Content-Type": "application/pdf",
        },
        body: JSON.stringify({ file: { display_name: displayName } }),
      });
      const url = start.headers.get("x-goog-upload-url");
      if (!url) throw new Error("File Search upload start: no upload URL");
      const done = await call("upload", url, {
        method: "POST",
        headers: { ...key, "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
        body: bytes as unknown as BodyInit,
      });
      const name = ((await done.json()) as { file?: { name?: string } }).file?.name;
      if (!name) throw new Error("File Search upload: no file name");
      return name;
    },

    async importFile(store: string, fileName: string): Promise<void> {
      const res = await call("import", `${BASE}/v1beta/${store}:importFile`, { method: "POST", headers: json, body: JSON.stringify({ fileName }) });
      let op = (await res.json()) as { name?: string; done?: boolean; error?: { code?: number } };
      const deadline = Date.now() + (deps.timeoutMs ?? 30 * 60_000);
      while (!op.done) {
        if (!op.name) throw new Error("File Search import: no operation name");
        if (Date.now() > deadline) throw new Error("File Search import: still running at the timeout");
        await sleep(deps.pollMs ?? 5_000);
        op = (await (await call("import status", `${BASE}/v1beta/${op.name}`, { headers: key })).json()) as typeof op;
      }
      if (op.error) throw new Error(`File Search import failed: error ${op.error.code ?? "?"}`);
    },

    async ask(store: string, question: string): Promise<FileSearchAnswer> {
      const res = await call("interaction", `${BASE}/v1beta/interactions`, {
        method: "POST",
        headers: { ...json, "Api-Revision": API_REVISION },
        body: JSON.stringify({
          model: FILE_SEARCH_MODEL,
          input: [{ type: "text", text: `Answer from the book, citing it: ${question}` }],
          tools: [{ type: "file_search", file_search_store_names: [store], top_k: FILE_SEARCH_TOP_K }],
          store: false,
        }),
      });
      const body = (await res.json()) as { steps?: Step[]; usage?: { total_input_tokens?: number; total_output_tokens?: number; total_tool_use_tokens?: number } };
      return {
        pages: citedPages(body),
        inputTokens: (body.usage?.total_input_tokens ?? 0) + (body.usage?.total_tool_use_tokens ?? 0),
        outputTokens: body.usage?.total_output_tokens ?? 0,
      };
    },

    async deleteFile(fileName: string): Promise<void> {
      await call("delete file", `${BASE}/v1beta/${fileName}`, { method: "DELETE", headers: key });
    },

    async deleteStore(store: string): Promise<void> {
      await call("delete store", `${BASE}/v1beta/${store}?force=true`, { method: "DELETE", headers: key });
    },
  };
}
