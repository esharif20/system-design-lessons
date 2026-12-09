// Reads the reviewer's AI SDK UI message stream (server-sent events of JSON chunks) into the few
// things the chat shows: text, tool calls and their results. Unknown chunk types are ignored.
export type ReviewEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; output: unknown }
  | { type: "error"; message: string };

export function parseChunk(line: string): ReviewEvent | null {
  if (!line.startsWith("data:")) return null;
  const body = line.slice(5).trim();
  if (!body || body === "[DONE]") return null;
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(body);
  } catch {
    return null;
  }
  switch (c.type) {
    case "text-delta":
      return typeof c.delta === "string" ? { type: "text", delta: c.delta } : null;
    case "tool-input-available":
      return { type: "tool", id: String(c.toolCallId), name: String(c.toolName), input: c.input };
    case "tool-output-available":
      return { type: "tool_result", id: String(c.toolCallId), output: c.output };
    case "tool-output-error":
      return { type: "error", message: "A check the reviewer tried did not work." };
    case "error":
      return { type: "error", message: typeof c.errorText === "string" ? c.errorText : "The reviewer stopped." };
    default:
      return null;
  }
}

export async function* readReview(res: Response): AsyncGenerator<ReviewEvent> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const l of lines) {
      const e = parseChunk(l);
      if (e) yield e;
    }
  }
  const last = parseChunk(buf);
  if (last) yield last;
}

const secs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

// "ran your design at 10x traffic -> p99 1.8 s" and the like, from a tool call and its output.
export function toolChip(name: string, input: unknown, output?: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  if (name === "read_canvas") return "read your design";
  if (name === "get_fact") return `looked up the fact "${String(i.id ?? "")}"`;
  if (name === "run_simulation") {
    const x = Number(i.rpsMultiplier ?? 1);
    const what = x === 1 ? "ran your design" : `ran your design at ${x}x traffic`;
    const ops = (output as { ops?: Record<string, { p99Ms?: number }> } | undefined)?.ops;
    const worst = ops ? Math.max(...Object.values(ops).map((o) => o.p99Ms ?? 0)) : undefined;
    return worst === undefined ? `${what} ...` : `${what} -> p99 ${secs(worst)}`;
  }
  return `used ${name}`;
}
