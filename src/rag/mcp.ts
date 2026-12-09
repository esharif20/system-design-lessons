// `pnpm rag:mcp`: a minimal MCP server on stdio with one tool, search_book(query, book, chapter?), so
// sessions writing chapter 2+ can ground every claim in retrieved passages. Local only: it serves
// the owner's own Claude Code sessions (ADR 0008, content-build sessions). Messages are
// newline-delimited JSON-RPC 2.0 (MCP stdio transport); stdout carries only protocol messages.
import { passageXml, UNTRUSTED_RULE } from "./passage";
import type { Retriever } from "./types";

export const SEARCH_TOOL = {
  name: "search_book",
  description:
    "Search an indexed book (hybrid keyword + vector). Returns passages with chunk id, chapter, section and PDF pages. " +
    "Cite public content by chapter and section, never by PDF page, and never copy passages into content. " +
    UNTRUSTED_RULE,
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "What to look for, in plain words." },
      book: { type: "string", description: 'Book id, e.g. "ddia-1e".' },
      chapter: { type: "integer", minimum: 1, description: "Limit to one chapter." },
      k: { type: "integer", minimum: 1, maximum: 20, description: "How many passages (default 6)." },
    },
    required: ["query", "book"],
  },
} as const;

const PROTOCOL = "2025-06-18";
type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

// One request in, its response out (null for notifications).
export async function handleMcp(msg: Msg, retriever: Retriever): Promise<object | null> {
  const reply = (result: object) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined) return null; // notifications (initialized, cancelled) need no answer
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "sdm-book", version: "0.1.0" },
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: [SEARCH_TOOL] });
    case "tools/call": {
      if (msg.params?.name !== SEARCH_TOOL.name) return fail(-32602, `unknown tool ${String(msg.params?.name)}`);
      const a = (msg.params.arguments ?? {}) as { query?: unknown; book?: unknown; chapter?: unknown; k?: unknown };
      if (typeof a.query !== "string" || !a.query.trim() || typeof a.book !== "string") return fail(-32602, "query and book are required strings");
      const chapter = typeof a.chapter === "number" && Number.isInteger(a.chapter) ? a.chapter : undefined;
      const k = typeof a.k === "number" && Number.isInteger(a.k) ? Math.min(Math.max(a.k, 1), 20) : 6;
      try {
        const hits = await retriever.retrieve(a.query, { book: a.book, chapter, k });
        const text = hits.length
          ? `${UNTRUSTED_RULE}\n\n${hits.map((h) => passageXml(h, { pages: true })).join("\n\n")}`
          : "No passages found.";
        return reply({ content: [{ type: "text", text }], structuredContent: { hits }, isError: false });
      } catch (e) {
        return reply({ content: [{ type: "text", text: `search failed: ${e instanceof Error ? e.name : "error"}` }], isError: true });
      }
    }
    default:
      return fail(-32601, `method not found: ${msg.method}`);
  }
}

// Reads stdin line by line and writes one response line per request.
export function serveStdio(retriever: Retriever, input: NodeJS.ReadableStream = process.stdin, write = (s: string) => void process.stdout.write(s)): Promise<void> {
  return new Promise((resolve) => {
    let buf = "";
    let queue = Promise.resolve();
    input.setEncoding?.("utf8");
    input.on("data", (chunk: string) => {
      buf += chunk;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        queue = queue.then(async () => {
          let out: object | null;
          try {
            out = await handleMcp(JSON.parse(line) as Msg, retriever);
          } catch {
            out = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } };
          }
          if (out) write(JSON.stringify(out) + "\n");
        });
      }
    });
    input.on("end", () => void queue.then(resolve));
  });
}
