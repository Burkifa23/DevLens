# OpenTelemetry ingest: DevLens for any backend language

Status: **proposed, not built.** Wire format decided by Albert on 2026-12-01: **option B**, both OTLP/JSON and OTLP/protobuf, so every OpenTelemetry SDK works directly. Building it still needs the group's agreement: it changes the architecture (a second ingest endpoint and a new trust boundary) and adds a dependency (`protobufjs`).

Date: 2026-12-01

## Problem

Today only part of DevLens works outside one stack:

| Part | Works with |
|---|---|
| Browser SDK | Any web frontend. It is plain JavaScript and doesn't depend on Next.js. |
| Server SDK | Node.js only. Tested with Next.js route handlers; Express-style `(req, res)` handlers are not supported. |
| Database spans | Prisma only. |
| Dashboard, graph, walk-through, AI export, MCP | Anything. They only read stored spans. |

A team with a Python, Go, Java, .NET, Ruby or PHP backend can't use DevLens. Writing and maintaining one SDK per language is not realistic.

## Proposal

Accept traces in the **OpenTelemetry (OTLP) format**. OpenTelemetry is the industry standard for traces, and has official SDKs for every major language. Those SDKs automatically record the common web frameworks and database drivers. Each backend then:
- keeps its normal OpenTelemetry setup;
- points the exporter at DevLens;
- adds the project's secret key as a header.

The browser SDK stays as it is. OpenTelemetry server instrumentation already continues the W3C `traceparent` header that DevLens sends, so the browser and server halves join into one trace automatically.

```
OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=https://<dashboard>/api/otlp/v1/traces
OTEL_EXPORTER_OTLP_TRACES_HEADERS=x-devlens-key=sk_…
```

## Design

### Endpoint

`POST /api/otlp/v1/traces`, following the OTLP/HTTP specification. It runs on the same Node.js runtime and uses the same limits as `/api/ingest`:
- at most 1 MiB per request;
- at most 600 spans per minute per project, shared with `/api/ingest`.

| Check | Response |
|---|---|
| Body over 1 MiB | 413 |
| `x-devlens-key` missing or unknown | 401 |
| A public key (`pk_…`) | 403. OTLP comes from servers, so only the secret key is accepted. |
| Over the rate limit | 429 with `Retry-After: 60`, which OTel exporters honour |
| Malformed body | 400 |
| Accepted | 200 `{ "partialSuccess": { "rejectedSpans": n, "errorMessage": "…" } }`, as OTLP specifies. Spans that can't be mapped are counted as rejected, not stored as guesses. |

Every stored span gets `ingestSource: "server-secret"`, exactly as today.

### Wire format: the decision to make

| Option | Works with | Cost |
|---|---|---|
| **A. OTLP/JSON only** | JavaScript SDKs directly. For other languages it works only through an **OpenTelemetry Collector** in front, configured to forward as JSON. | No new dependency. Users must run an extra service. |
| **B. OTLP/JSON and protobuf** | Every OpenTelemetry SDK directly. Their default is `http/protobuf`, and several (Python and Go among them) have no JSON option. | One dependency (`protobufjs`) plus the OTLP `.proto` files, vendored. |

**Decision: B** (chosen 2026-12-01). Option A technically supports "any language", but in practice nobody would run a Collector just to try DevLens. Option B is one well-known dependency, and AGENTS.md requires the group's agreement before adding it. gRPC stays out of scope: OTLP/HTTP is enough, and every SDK supports it.

### Mapping an OTLP span to a DevLens span

The rule from the ingest design still holds: **allowlist, never guess.** Anything below that can't be mapped is left out.

| DevLens field | From OTLP |
|---|---|
| `id`, `traceId`, `parentSpanId` | `spanId`, `traceId`, `parentSpanId`. These are hex strings in OTLP/JSON and bytes in protobuf, converted to hex. The 16- and 32-hex checks are unchanged. |
| `name` | `name`, redacted and truncated as today |
| `kind` | `database` if `db.system.name` or `db.system` is set. `http` if `http.request.method` or `http.method` is set (server or client). Otherwise `function`. `browser` is never accepted from OTLP. |
| `startTime`, `durationMs` | `startTimeUnixNano`, and `endTimeUnixNano − startTimeUnixNano` rounded to ms |
| `status` | `error` when `status.code` is `STATUS_CODE_ERROR` (2), else `ok`. OTel already marks 5xx server spans as errors, which matches the DevLens status policy. |
| `errorMessage` | The first `exception` event's `exception.type: exception.message`, else `status.message`. Sanitized. |
| `source` | `code.file.path` + `code.line.number` (or the older `code.filepath` / `code.lineno`). Failing that, the first frame inside the app in `exception.stacktrace`, with one small parser per stack format: Python, Java/.NET, Go, Node, Ruby, PHP. The path must be relative to the repository. Absolute paths are made relative using a `devlens.repo_root` resource attribute, or dropped. |
| `attributes.method` | `http.request.method` / `http.method` |
| `attributes.path` | `url.path` / `http.target` / `http.route`, with query and fragment stripped |
| `attributes.httpStatus` | `http.response.status_code` / `http.status_code` |
| `attributes.model`, `.operation` | `db.collection.name` / `db.sql.table`, and `db.operation.name` / `db.operation` |
| `attributes.commitSha` | Resource attribute `vcs.ref.head.revision`, or `devlens.commit_sha`. Only a full 40-hex SHA, as today. |

**Never stored**, even when present:
- `db.query.text` / `db.statement`, which hold SQL that can carry values;
- `url.full`, `url.query`;
- headers and cookies;
- `enduser.*` and `user.*`;
- every attribute not listed above.

These are the OTel equivalents of what the Node SDK already refuses to record. The export sanitizes again, unchanged.

### What stays the same

- `failurePath`, the verdict, the graph, the walk-through, the AI export and the MCP server. They already work only on stored spans.
- The P2002 chip is Prisma-specific. Other databases show their error message as-is, which the code already handles.

## Testing

- **Mapping unit tests (TDD):** recorded OTLP payloads from real auto-instrumentation, kept as fixtures:
  - Python (Flask + SQLAlchemy);
  - Go (`net/http` + `database/sql`);
  - Java (Spring + JDBC);
  - Node (`@opentelemetry/sdk-node`).
  - Assert the kinds, statuses, error messages, source lines, and that the query text is dropped.
- **Stack-trace parsers:** one test per language format, including frames outside the app being skipped.
- **Endpoint tests:** each check in the table above, protobuf and JSON, and the shared rate limit.
- **End to end:** a small Python app instrumented with OpenTelemetry, behind the existing browser SDK, produces one linked browser → server → database trace whose root cause shows the right `file:line`.

## Docs

A new docs page, "Other languages": the two environment variables, a minimal setup for Python, Go and Java, and the mapping table in plain words. The Overview's "What it works with" table moves Python, Go, Java and others from "planned" to "supported".

## Effort and risks

- About 2–3 days for one person: endpoint, mapping, parsers, tests, docs. Most of the risk is in the stack-trace parsers and in instrumentation libraries that don't follow the current semantic conventions; the fixtures exist to catch that.
- OpenTelemetry semantic conventions have changed names over time (`http.method` became `http.request.method`). The mapping reads both.
- Auto-instrumentation can create many spans (middleware, template rendering), and the rate limit counts them all. The docs should show how to switch off noisy instrumentations.

## Out of scope

- gRPC transport.
- OTel logs and metrics.
- Sampling configuration (users set it in their SDK).
- Replacing the Node SDK. It stays, because it records things auto-instrumentation doesn't, such as Prisma errors cut to their code and source lines from source maps.
