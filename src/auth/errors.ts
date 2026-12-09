// Errors that cross the HTTP boundary. Services throw ApiFailure with a contract code; route handlers
// turn it into { error, message } with the status from ERROR_STATUS. Anything else is a bug and gets
// a 500 with code "internal" and no details.
import { ERROR_STATUS, type ApiError, type ErrorCode } from "@/src/contracts";

export class ApiFailure extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiFailure";
  }
  toJSON(): ApiError {
    return { error: this.code, message: this.message };
  }
}

export const apiError = (code: ErrorCode, message: string): ApiError => ({ error: code, message });

export function errorResponse(e: unknown): Response {
  if (e instanceof ApiFailure) return Response.json(e.toJSON(), { status: ERROR_STATUS[e.code] });
  console.error(e);
  const body: ApiError = { error: "internal", message: "Something went wrong." };
  return Response.json(body, { status: ERROR_STATUS.internal });
}

// Parses a JSON body with a contract schema; a bad body is bad_request, not a crash.
export async function parseBody<T>(req: Request, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { message: string } } }): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiFailure("bad_request", "The body must be JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiFailure("bad_request", parsed.error.message);
  return parsed.data;
}
