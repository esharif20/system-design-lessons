// Ask the book is local only (ADR 0008 amendment; owner, GH-39): book passages must not pass through
// hosted functions, so a production build answers 404 for /ask and /api/ask. `next dev` is unchanged.
export const askEnabled = (env: { NODE_ENV?: string }): boolean => env.NODE_ENV !== "production";

export const notFoundResponse = () => Response.json({ error: "not_found", message: "Not found." }, { status: 404 });
