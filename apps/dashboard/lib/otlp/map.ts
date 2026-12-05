import { cutText, SpanSchema, type Span } from "@devlenshq/shared";
import { sourceFromStacktrace } from "@/lib/otlp/stack";
import type { OtlpAttributes, OtlpSpan, OtlpTracesRequest, OtlpValue } from "@/lib/otlp/types";

/** OTLP SpanKind values DevLens tells apart. */
const SPAN_KIND_SERVER = 2;
const STATUS_CODE_ERROR = 2;

/**
 * The first of `keys` present in `attrs`: semantic conventions renamed attributes over time, so
 * both names are read.
 */
function attr(attrs: OtlpAttributes, ...keys: string[]): OtlpValue | undefined {
  for (const key of keys) if (attrs[key] !== undefined && attrs[key] !== null) return attrs[key];
  return undefined;
}

const str = (v: OtlpValue | undefined): string | undefined =>
  typeof v === "string" && v.length > 0 ? v : undefined;
const int = (v: OtlpValue | undefined): number | undefined => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) ? n : undefined;
};

/** A URL path without query string or fragment (the sanitizer strips them again on the way in). */
const pathOnly = (path: string): string => path.split(/[?#]/)[0]!;

/**
 * The DevLens kind: database if it names a database system, http if it names an HTTP method, else
 * function. Never browser.
 */
function kindOf(span: OtlpSpan): Span["kind"] {
  if (attr(span.attributes, "db.system.name", "db.system") !== undefined) return "database";
  if (attr(span.attributes, "http.request.method", "http.method") !== undefined) return "http";
  return "function";
}

/**
 * The statements DevLens reads an operation and a table from; anything else (PRAGMA, CALL, …) gives
 * neither.
 */
const DML = /^\s*(SELECT|INSERT|UPDATE|DELETE)\b/i;
/**
 * The table after INSERT INTO / UPDATE / DELETE FROM / FROM, unquoted, schema dropped:
 * `"public"."accounts"` → accounts.
 */
const TABLE =
  /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|FROM)\s+((?:[`"[]?\w+[`"\]]?\.)*[`"[]?\w+[`"\]]?)/i;

/**
 * Only the table name and the operation keyword are read from a statement; the statement itself
 * (which can hold values) is never kept. Instrumentations that set db.collection.name or
 * db.sql.table don't need this; SQLAlchemy's, for one, only sets the statement.
 */
function fromStatement(statement: string | undefined): { model?: string; operation?: string } {
  const dml = statement ? DML.exec(statement) : null;
  if (!statement || !dml) return {};
  const table = TABLE.exec(statement)?.[1]
    ?.split(".")
    .pop()
    ?.replace(/[`"[\]]/g, "");
  return { operation: dml[1]!.toUpperCase(), ...(table && { model: table }) };
}

/** The allowlisted attributes, and nothing else. */
function attributesOf(span: OtlpSpan, commitSha: string | undefined): Span["attributes"] {
  const a = span.attributes;
  const out: Span["attributes"] = {};
  const method = str(attr(a, "http.request.method", "http.method"));
  const path = str(attr(a, "url.path", "http.target", "http.route"));
  const httpStatus = int(attr(a, "http.response.status_code", "http.status_code"));
  const parsed = fromStatement(str(attr(a, "db.query.text", "db.statement")));
  const model = str(attr(a, "db.collection.name", "db.sql.table")) ?? parsed.model;
  // Some instrumentations put more than the keyword here (SQLAlchemy: "INSERT app.db").
  const operation =
    str(attr(a, "db.operation.name", "db.operation"))?.split(/\s+/)[0] ?? parsed.operation;
  if (method) out.method = method.slice(0, 2000);
  if (path) out.path = pathOnly(path).slice(0, 2000);
  if (httpStatus !== undefined) out.httpStatus = httpStatus;
  if (model) out.model = model.slice(0, 2000);
  if (operation) out.operation = operation.slice(0, 2000);
  if (commitSha) out.commitSha = commitSha;
  return out;
}

/**
 * The first line of a message. Database drivers append the statement and its values on later
 * lines (SQLAlchemy's "[SQL: …]" and "[parameters: ('a@b.c',)]", Postgres's "DETAIL: Key
 * (email)=(a@b.c)"), the OTel counterpart of what the Node SDK cuts from Prisma errors.
 */
const firstLine = (text: string | undefined): string | undefined =>
  str(text?.split(/\r\n|[\r\n\u2028\u2029\u0085]/)[0]?.trim());

/** The longest error message stored (the span schema's limit). */
const MAX_MESSAGE = 8000;

/**
 * Messages that are SQL errors, whose quoted parts are values (H2: VALUES ( 'a@b.c' ), MySQL:
 * Duplicate entry 'a@b.c').
 */
const SQL_ERROR = /\b(SQL|VALUES|Duplicate entry|constraint)\b/i;

/**
 * Hides single-quoted literals ('a@b.c' → '…') in a database span's message, or in any message
 * that reads like a SQL error, and double-quoted ones right after a colon (Postgres's style). Some
 * drivers put the submitted value in the first line, which `firstLine` keeps. Other messages keep
 * their quotes ("KeyError: 'email'" names a key, not a value).
 */
function hideSqlValues(message: string | undefined, database: boolean): string | undefined {
  if (!message || !(database || SQL_ERROR.test(message))) return message;
  return (
    message
      .replace(/'(?:[^'\\]|\\.|'')*'/g, "'…'")
      // Postgres quotes a rejected value after a colon (invalid input syntax for type integer:
      // "abc"); a quoted name after a word (constraint "users_email_key") is kept, and so is quoted
      // SQL text (H2's "… VALUES ( '…' )"), whose values the line above already hid.
      .replace(/(:\s*)"((?:[^"\\]|\\.)*)"/g, (whole, colon: string, inner: string) =>
        inner.includes("'") ? whole : `${colon}"…"`,
      )
  );
}

/**
 * "Type: message" from the first exception event, else the status message (first lines only), else
 * nothing.
 */
function errorMessageOf(span: OtlpSpan): string | undefined {
  // Cut to the stored maximum *before* any regex runs, so the work is bounded.
  const capped = (v: OtlpValue | undefined) => str(v)?.slice(0, MAX_MESSAGE);
  const exception = span.events.find((e) => e.name === "exception");
  if (exception) {
    const type = firstLine(capped(exception.attributes["exception.type"]));
    const message = firstLine(capped(exception.attributes["exception.message"]));
    const text = type && message ? `${type}: ${message}` : (message ?? type);
    if (text) return text;
  }
  return firstLine(capped(span.status.message));
}

/**
 * `code.file.path`/`code.line.number` (or the older `code.filepath`/`code.lineno`), else the
 * exception's stack trace.
 */
function sourceOf(span: OtlpSpan, repoRoot: string | undefined): Span["source"] {
  const file = str(attr(span.attributes, "code.file.path", "code.filepath"));
  const line = int(attr(span.attributes, "code.line.number", "code.lineno"));
  if (file && line !== undefined && line > 0 && line <= MAX_INT) {
    // Reuse the stack parser's path rules by handing it a one-frame Python-style trace.
    const located = sourceFromStacktrace(`  File "${file}", line ${line}, in f`, repoRoot);
    if (located) return located;
  }
  const stack = str(
    span.events.find((e) => e.name === "exception")?.attributes["exception.stacktrace"],
  );
  return stack ? sourceFromStacktrace(stack, repoRoot) : undefined;
}

/**
 * Nanoseconds per millisecond, and zero, as BigInt (the dashboard targets ES2017, so no `1n`
 * literals).
 */
const NS_PER_MS = BigInt(1_000_000);
const ZERO = BigInt(0);
/**
 * Limits that keep a span storable: JS Date's range, and Postgres `integer` for the duration and
 * line.
 */
const MAX_DATE_MS = BigInt(8_640_000_000_000_000);
const MAX_INT = 2_147_483_647;

/**
 * ISO time of a nanosecond timestamp, at millisecond precision (exact: BigInt, no float rounding).
 */
const isoOfNanos = (nanos: bigint): string => new Date(Number(nanos / NS_PER_MS)).toISOString();

/** Converts one OTLP span, or returns null when it can't be mapped without guessing. */
function mapSpan(
  span: OtlpSpan,
  repoRoot: string | undefined,
  commitSha: string | undefined,
): Span | null {
  let start: bigint;
  let end: bigint;
  try {
    start = BigInt(span.startTimeUnixNano);
    end = BigInt(span.endTimeUnixNano);
  } catch {
    return null;
  }
  if (start <= ZERO || end < start) return null;
  // Out-of-range numbers reject only this span; otherwise toISOString or the database insert
  // would throw and lose the whole batch.
  if (start / NS_PER_MS > MAX_DATE_MS || (end - start) / NS_PER_MS > BigInt(MAX_INT)) return null;

  const failed = span.status.code === STATUS_CODE_ERROR;
  const errorMessage = failed
    ? hideSqlValues(errorMessageOf(span), kindOf(span) === "database")?.slice(0, 8000)
    : undefined;
  let source =
    failed ||
    span.attributes["code.file.path"] !== undefined ||
    span.attributes["code.filepath"] !== undefined
      ? sourceOf(span, repoRoot)
      : undefined;
  const parent =
    span.parentSpanId && !/^0+$/.test(span.parentSpanId) ? span.parentSpanId : undefined;
  // A path too long to store loses the source, not the whole span.
  if (source && source.file.length > 500) source = undefined;
  const kind = kindOf(span);
  const attributes = attributesOf(span, commitSha);
  // A bare file name (a Java or .NET frame has no directory) is shown, but a GitHub link built
  // from it would point at the repository root and 404, so this span gets no commit to link with.
  if (source && !source.file.includes("/")) delete attributes.commitSha;
  // Older conventions allow the statement itself as a database span's name, values included:
  // name it by operation and table instead.
  const name =
    kind === "database" && DML.test(span.name)
      ? [attributes.operation, attributes.model].filter(Boolean).join(" ") || "database query"
      : span.name;

  const candidate = {
    id: span.spanId,
    traceId: span.traceId,
    ...(parent && { parentSpanId: parent }),
    name: cutText(name, 200),
    kind,
    startTime: isoOfNanos(start),
    durationMs: Number((end - start) / NS_PER_MS),
    status: failed ? "error" : "ok",
    ...(errorMessage && { errorMessage }),
    ...(source && { source }),
    attributes,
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
