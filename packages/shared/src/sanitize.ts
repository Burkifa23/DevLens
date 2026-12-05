import type { Span } from "./span.ts";

/**
 * The only attributes DevLens keeps. Anything else (request bodies, headers,
 * custom payloads) is dropped, because an allowlist cannot leak a field nobody
 * thought of — a blocklist can.
 */
const ALLOWED_ATTRIBUTES = new Set([
  "method",
  "path",
  "httpStatus",
  "model",
  "operation",
  "commitSha",
]);

const MAX_STRING = 500;
// SpanSchema allows names of 1–200 characters. Ingest validates a whole batch at once, so one
// name outside that range would get every span in the batch rejected, not just its own.
const MAX_NAME = 200;
const EMPTY_NAME = "(unnamed span)";

/**
 * Cuts `text` to at most `max` UTF-16 code units (what JavaScript's `.length` and the schema's
 * limits count), without leaving half of a character that takes two units, such as an emoji:
 * a plain `.slice` would end the name in a broken "�".
 */
export function cutText(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

// Best-effort free-text redaction. It cannot catch every piece of personal
// data, so SDK callers must still use static span names and safe messages.
const EMAIL = /[^\s@()<>"'`]+@[^\s@()<>"'`]+\.[^\s@()<>"'`]+/g;
const BEARER = /\bBearer\s+\S+/gi;
// "password=hunter2", "session: abc" -> keep the key, hide the value.
const SENSITIVE_PAIR =
  /(\b\w*(?:pass|secret|token|auth|cookie|session|email|card)\w*\s*[:=]\s*)[^\s,;&]+/gi;

function redact(text: string): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(SENSITIVE_PAIR, "$1[redacted]")
    .slice(0, MAX_STRING);
}

/**
 * Keeps only the path of a URL: no origin, userinfo, query string or fragment (where tokens hide).
 */
function stripUrl(value: string): string {
  try {
    return new URL(value).pathname; // absolute URL, e.g. https://user:pw@host/a?b
  } catch {
    return value.split(/[?#]/, 1)[0] ?? ""; // relative path, e.g. /a?b#c
  }
}

/**
 * A source file must be repo-relative: no absolute paths (which reveal the
 * server's folders), no `..` traversal, no URL schemes, no control characters.
 */
function isSafeSourceFile(file: string): boolean {
  return (
    !file.startsWith("/") &&
    !file.includes("\\") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(file) && // C:, file:, http: ...
    !file.split("/").includes("..") &&
    // eslint-disable-next-line no-control-regex -- matching control characters is the point
    !/[\u0000-\u001f\u007f]/.test(file)
  );
}

/**
 * Removes sensitive or unsafe data from a span before it is stored.
 *
 * Runs on the server at the ingest trust boundary (Task 4), so a modified SDK
 * cannot skip it. Generic so that a `StoredSpan` keeps its server-derived
 * `ingestSource`. Returns a new object; the input is not modified.
 *
 * - attributes: allowlist only; `path` loses query/fragment/origin; strings redacted
 * - name: redacted, cut to 200 chars (the schema's limit), "(unnamed span)" when empty
 * - errorMessage: emails, bearer tokens and `secret=value` pairs redacted; max 500 chars
 * - source: dropped unless it is a safe repo-relative path with a positive line
 */
export function sanitizeSpan<T extends Span>(span: T): T {
  const attributes: Span["attributes"] = {};
  for (const [key, value] of Object.entries(span.attributes)) {
    // Unknown keys are skipped, not copied: an allowlist can't leak a field nobody thought of.
    if (!ALLOWED_ATTRIBUTES.has(key)) continue;
    attributes[key] =
      typeof value === "string" ? redact(key === "path" ? stripUrl(value) : value) : value;
  }

  // Pull out the fields that need checking; `rest` (ids, times, kind, status) is copied as is.
  const { source, errorMessage, ...rest } = span;
  const safeSource =
    source && Number.isInteger(source.line) && source.line > 0 && isSafeSourceFile(source.file)
      ? source
      : undefined;

  return {
    ...rest,
    // `|| EMPTY_NAME`: an empty name would fail the schema and sink the whole batch.
    name: cutText(redact(span.name), MAX_NAME) || EMPTY_NAME,
    attributes,
    ...(errorMessage !== undefined && { errorMessage: redact(errorMessage) }),
    ...(safeSource && { source: { file: safeSource.file, line: safeSource.line } }),
    // The cast: the spread keeps T's extra fields (e.g. a stored span's ingestSource).
  } as T;
}
