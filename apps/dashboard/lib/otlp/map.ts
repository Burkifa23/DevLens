import { SpanSchema, type Span } from "@devlenshq/shared";
import { sourceFromStacktrace } from "@/lib/otlp/stack";
import type { OtlpAttributes, OtlpSpan, OtlpTracesRequest, OtlpValue } from "@/lib/otlp/types";

/** OTLP SpanKind values DevLens tells apart. */
const SPAN_KIND_SERVER = 2;
const STATUS_CODE_ERROR = 2;

/** The first of `keys` present in `attrs`: semantic conventions renamed attributes over time, so both names are read. */
function attr(attrs: OtlpAttributes, ...keys: string[]): OtlpValue | undefined {
  for (const key of keys) if (attrs[key] !== undefined && attrs[key] !== null) return attrs[key];
  return undefined;
}

const str = (v: OtlpValue | undefined): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);
const int = (v: OtlpValue | undefined): number | undefined => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) ? n : undefined;
};

/** A URL path without query string or fragment (the sanitizer strips them again on the way in). */
const pathOnly = (path: string): string => path.split(/[?#]/)[0]!;

/** The DevLens kind: database if it names a database system, http if it names an HTTP method, else function. Never browser. */
function kindOf(span: OtlpSpan): Span["kind"] {
  if (attr(span.attributes, "db.system.name", "db.system") !== undefined) return "database";
  if (attr(span.attributes, "http.request.method", "http.method") !== undefined) return "http";
  return "function";
}

/** The allowlisted attributes, and nothing else. */
function attributesOf(span: OtlpSpan, commitSha: string | undefined): Span["attributes"] {
  const a = span.attributes;
  const out: Span["attributes"] = {};
  const method = str(attr(a, "http.request.method", "http.method"));
  const path = str(attr(a, "url.path", "http.target", "http.route"));
  const httpStatus = int(attr(a, "http.response.status_code", "http.status_code"));
  const model = str(attr(a, "db.collection.name", "db.sql.table"));
  const operation = str(attr(a, "db.operation.name", "db.operation"));
  if (method) out.method = method.slice(0, 2000);
  if (path) out.path = pathOnly(path).slice(0, 2000);
  if (httpStatus !== undefined) out.httpStatus = httpStatus;
  if (model) out.model = model.slice(0, 2000);
  if (operation) out.operation = operation.slice(0, 2000);
  if (commitSha) out.commitSha = commitSha;
  return out;
}

/** "Type: message" from the first exception event, else the status message, else nothing. */
function errorMessageOf(span: OtlpSpan): string | undefined {
  const exception = span.events.find((e) => e.name === "exception");
  if (exception) {
    const type = str(exception.attributes["exception.type"]);
    const message = str(exception.attributes["exception.message"]);
    const text = type && message ? `${type}: ${message}` : (message ?? type);
    if (text) return text;
  }
  return str(span.status.message);
}

/** `code.file.path`/`code.line.number` (or the older `code.filepath`/`code.lineno`), else the exception's stack trace. */
function sourceOf(span: OtlpSpan, repoRoot: string | undefined): Span["source"] {
  const file = str(attr(span.attributes, "code.file.path", "code.filepath"));
  const line = int(attr(span.attributes, "code.line.number", "code.lineno"));
  if (file && line !== undefined && line > 0) {
    // Reuse the stack parser's path rules by handing it a one-frame Python-style trace.
    const located = sourceFromStacktrace(`  File "${file}", line ${line}, in f`, repoRoot);
    if (located) return located;
  }
  const stack = str(span.events.find((e) => e.name === "exception")?.attributes["exception.stacktrace"]);
  return stack ? sourceFromStacktrace(stack, repoRoot) : undefined;
}

/** Nanoseconds per millisecond, and zero, as BigInt (the dashboard targets ES2017, so no `1n` literals). */
const NS_PER_MS = BigInt(1_000_000);
const ZERO = BigInt(0);

/** ISO time of a nanosecond timestamp, at millisecond precision (exact: BigInt, no float rounding). */
const isoOfNanos = (nanos: bigint): string => new Date(Number(nanos / NS_PER_MS)).toISOString();

/** Converts one OTLP span, or returns null when it can't be mapped without guessing. */
function mapSpan(span: OtlpSpan, repoRoot: string | undefined, commitSha: string | undefined): Span | null {
  let start: bigint;
  let end: bigint;
  try {
    start = BigInt(span.startTimeUnixNano);
    end = BigInt(span.endTimeUnixNano);
  } catch {
    return null;
  }
  if (start <= ZERO || end < start) return null;

  const failed = span.status.code === STATUS_CODE_ERROR;
  const errorMessage = failed ? errorMessageOf(span)?.slice(0, 8000) : undefined;
  const source = failed || span.attributes["code.file.path"] !== undefined || span.attributes["code.filepath"] !== undefined
    ? sourceOf(span, repoRoot)
    : undefined;
  const parent = span.parentSpanId && !/^0+$/.test(span.parentSpanId) ? span.parentSpanId : undefined;

  const candidate = {
    id: span.spanId,
    traceId: span.traceId,
    ...(parent && { parentSpanId: parent }),
    name: span.name.slice(0, 200),
    kind: kindOf(span),
    startTime: isoOfNanos(start),
    durationMs: Number((end - start) / NS_PER_MS),
    status: failed ? "error" : "ok",
    ...(errorMessage && { errorMessage }),
    ...(source && { source }),
    attributes: attributesOf(span, commitSha),
  };
  const parsed = SpanSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/**
 * Maps an OTLP traces request to DevLens spans (OpenTelemetry ingest, Task 2). Allowlist only:
 * the fields in the spec's mapping table are read and everything else is dropped, so SQL text,
 * full URLs, headers and user attributes never reach the database. A span that can't be mapped
 * without guessing (bad ids, an end before its start, an empty name) is counted in `rejected`.
 *
 * Per resource, `devlens.repo_root` makes absolute source paths repository-relative, and
 * `vcs.ref.head.revision` or `devlens.commit_sha` (a full 40-hex SHA only) becomes `commitSha`.
 * `kind: "server"` HTTP spans and others follow OTel's status: a 4xx answer stays ok, as in the
 * DevLens status policy. The result still goes through `sanitizeSpan` before it is stored.
 */
export function mapOtlpRequest(req: OtlpTracesRequest): { spans: Span[]; rejected: number } {
  const spans: Span[] = [];
  let rejected = 0;
  for (const { resource, spans: otlpSpans } of req.resourceSpans) {
    const repoRoot = str(resource["devlens.repo_root"]);
    const revision = str(attr(resource, "vcs.ref.head.revision", "devlens.commit_sha"));
    const commitSha = revision && /^[0-9a-f]{40}$/.test(revision) ? revision : undefined;
    for (const span of otlpSpans) {
      const mapped = mapSpan(span, repoRoot, commitSha);
      if (mapped) spans.push(mapped);
      else rejected++;
    }
  }
  return { spans, rejected };
}

/** Exported for tests and docs: the OTLP kind DevLens treats as an incoming request. */
export const OTLP_SPAN_KIND_SERVER = SPAN_KIND_SERVER;
