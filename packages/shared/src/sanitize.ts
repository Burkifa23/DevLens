import type { Span } from "./span.ts";

/** The only attributes DevLens keeps. An allowlist can't leak a field nobody thought of. */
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

/** Cuts `text` to `max` UTF-16 code units without splitting a character such as an emoji. */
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
 * Removes sensitive or unsafe data from a span. Runs on the server too, so a modified SDK can't
 * skip it.
 * - Attributes are an allowlist, and `path` loses its query string.
 * - Emails, bearer tokens and `secret=value` pairs are redacted from names and messages.
 * - `source` is dropped unless it is a safe repo-relative path.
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
