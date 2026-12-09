// What the rag:* commands may print about an error. A failed drizzle query's message holds its SQL
// and parameters, which can be passages or context sentences (ADR 0008: never in logs), so it is
// reduced to its database error code.
import { DrizzleQueryError } from "drizzle-orm/errors";

export function safeError(e: unknown): string {
  if (!(e instanceof Error)) return "error";
  if (e instanceof DrizzleQueryError || e.message.startsWith("Failed query")) {
    const code = (e.cause as { code?: unknown } | undefined)?.code;
    return `database query failed${typeof code === "string" ? ` (${code})` : ""}`;
  }
  return e.message.split("\n")[0].slice(0, 200);
}
