import { localize } from "../localize";

// What went wrong, in words. Home Assistant rejects a call in several shapes:
//
//   { code, message }                 the action itself failed
//   { type: "result", error: {…} }    the connection was lost under way
//   3                                 the same, before anything was sent
//   Error, string                     everything else
//
// Read as `e.message ?? String(e)` the second one came out as
// "[object Object]".

/** home-assistant-js-websocket's ERR_CONNECTION_LOST. */
const CONNECTION_LOST = 3;
const MAX_LENGTH = 160;

interface Failure {
  code?: unknown;
  message?: unknown;
}

function failure(e: unknown): Failure {
  if (typeof e === "string") return { message: e };
  if (typeof e === "number") return { code: e };
  if (!e || typeof e !== "object") return {};
  const inner = (e as { error?: unknown }).error;
  if (inner && typeof inner === "object") return inner as Failure;
  // callApi: { error, status_code, body: { message } }
  const body = (e as { body?: unknown }).body;
  if (body && typeof body === "object" && typeof (body as Failure).message === "string") return body as Failure;
  if (typeof inner === "string" && !(e as Failure).message) return { message: inner };
  return e as Failure;
}

export function isConnectionLost(e: unknown): boolean {
  const f = failure(e);
  return f.code === CONNECTION_LOST || (typeof f.message === "string" && /^connection lost$/i.test(f.message.trim()));
}

/** Why it failed: a sentence without its full stop, never empty and never an object. */
export function errorReason(e: unknown, language: string): string {
  if (isConnectionLost(e)) return localize("common_err_connection", language);
  const { code, message } = failure(e);
  if (code === "unauthorized") return localize("common_err_unauthorized", language);
  if (code === "timeout") return localize("common_err_timeout", language);
  const text = typeof message === "string" ? message.replace(/\s+/g, " ").trim() : "";
  if (!text || text === "[object Object]") return localize("common_err_unknown", language);
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH - 1)}…` : text.replace(/\.$/, "");
}

/** What failed and why: "Cameras on/off did not work: the connection …". */
export function errorMessage(what: string, e: unknown, language: string): string {
  // The answer is what got lost; the command may well have arrived. Claiming a
  // door did not open would be a guess.
  if (isConnectionLost(e)) return localize("common_failed_unsure", language).replace("{name}", () => what);
  return localize("common_failed_named", language)
    .replace("{name}", () => what)
    .replace("{reason}", () => errorReason(e, language));
}
