# OpenTelemetry Ingest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any backend that uses OpenTelemetry (Python, Go, Java, .NET, Ruby, PHP, Node) can send traces to DevLens. The traces must arrive with the same privacy rules, root cause, walk-through and AI export as spans from the DevLens Node SDK.

**Architecture:** A new endpoint, `POST /api/otlp/v1/traces`, accepts OTLP/HTTP in JSON and in protobuf. It decodes either format into one normalized shape, then maps each OTLP span to a DevLens `Span` through an allowlist: unknown fields are dropped, never guessed. From there it reuses the existing pipeline: find the project by secret key, rate-limit, sanitize, store. Nothing downstream of the `Span` table changes.

**Tech Stack:** Next.js 16 route handler (Node.js runtime), zod 4, Prisma 7, Vitest 3, Playwright. One new dependency, `protobufjs`, agreed in the spec.

**Spec:** `docs/superpowers/specs/2026-12-01-opentelemetry-ingest-design.md`

**When:** after submission (Sat 5 Dec 2026). Work on a new branch `feat/otlp-ingest`, cut from `developer` once the UI branches are merged. The group must agree on `protobufjs` before Task 3.

## Global Constraints

- Node.js runtime only: `export const runtime = "nodejs"` on the route.
- Never store secrets, PII, query arguments or SQL text. `db.query.text`, `db.statement`, `url.full`, `url.query`, headers, cookies, `enduser.*`, `user.*` and every attribute not in the mapping table are dropped.
- Never fabricate a source location. When no safe, repo-relative `file:line` is found, leave `source` out.
- Shared limits with `/api/ingest`: 1 MiB per request, and 600 spans/minute/project through the same `allowSpans` counter.
- Only the secret key (`sk_…`), sent in the `x-devlens-key` header. A `pk_…` key gets 403. Every stored span is `ingestSource: "server-secret"`.
- `kind: "browser"` is never produced from OTLP.
- Every mapped span must pass `SpanSchema` (16/32 lowercase hex ids that aren't all zero, name 1–200 characters, `errorMessage` ≤ 8000, attribute strings ≤ 2000), then `sanitizeSpan`, before insert. A span that fails is counted in `rejectedSpans`, not stored.
- No new dependency besides `protobufjs`. The OTLP `.proto` files are vendored as a JSON descriptor, generated once by a script that uses `protobufjs` itself.
- Documentation is part of done: TSDoc on every export, the dashboard README section, `docs/architecture.md`, and the docs site page (Task 7).

## Review Focus

1. **Ids in base64.** Some OTLP/JSON producers send `traceId`/`spanId` as base64 (the protobuf-JSON default) instead of hex. Expect: a value that decodes to 16 or 8 bytes is accepted and converted to hex. Test in Task 3.
2. **512-span batches.** OTel's `BatchSpanProcessor` exports up to 512 spans by default, which is more than `/api/ingest`'s 500. Expect: accepted when within the rate budget, with no per-request span cap other than 1 MiB. Test in Task 4.
3. **Nanosecond timestamps above 2^53**, as JSON numbers or strings. Expect: exact millisecond start times, using `BigInt` with no float rounding. Test in Task 3.
4. **Empty `parentSpanId`** (`""` in JSON, zero-length bytes in protobuf) or all zeros. Expect: the span is a root, not rejected. Test in Task 2.
5. **Overlong names and messages.** Route names over 200 characters and stack-trace messages over 8000. Expect: truncated to the schema limits, not rejected. Test in Task 2.

---

## File structure

| File | Responsibility |
|---|---|
| `apps/dashboard/lib/otlp/types.ts` | The normalized OTLP shape both decoders produce. |
| `apps/dashboard/lib/otlp/stack.ts` | `sourceFromStacktrace`: first in-app `file:line` from Python, Java/.NET, Go, Node, Ruby and PHP traces. |
| `apps/dashboard/lib/otlp/map.ts` | `mapOtlpRequest`: normalized request → DevLens `Span[]` plus the rejected count. Allowlist only. |
| `apps/dashboard/lib/otlp/decode.ts` | `decodeOtlpJson`, `decodeOtlpProtobuf`, `encodeExportResponse`. |
| `apps/dashboard/lib/otlp/otlp-proto.json` | Vendored protobuf descriptor (generated, committed). |
| `scripts/generate-otlp-proto.mjs` | Regenerates the descriptor from the pinned upstream `.proto` files. |
| `apps/dashboard/lib/otlp/ingest.ts` | `handleOtlpIngest`: checks, mapping, insert, OTLP responses. |
| `apps/dashboard/app/api/otlp/v1/traces/route.ts` | Route wrapper. |
| `apps/dashboard/lib/ingest.ts` | Modified: export `readBodyBytes`, `findProjectByKey` and `toRow` for reuse. |
| `apps/dashboard/test/otlp-*.test.ts`, `test/fixtures/otlp/` | Unit and fixture tests. |
| `scripts/otlp-capture.mjs` | Records real exporter payloads as fixtures (Task 5). |
| `e2e/fixtures/python-otel/`, `e2e/otlp.spec.ts` | Python end-to-end check (Task 6). |
| `apps/dashboard/app/docs/other-languages/page.tsx` | Docs page (Task 7). |

---

### Task 1: Stack-trace parsers

**Files:**
- Create: `apps/dashboard/lib/otlp/stack.ts`
- Test: `apps/dashboard/test/otlp-stack.test.ts`

**Interfaces:**
- Produces: `sourceFromStacktrace(stacktrace: string, repoRoot?: string): { file: string; line: number } | undefined`

Approach: try each language's frame pattern line by line, in order of appearance. Return the first frame whose file is in the app:
- not under `site-packages`, `dist-packages`, `node_modules`, `vendor/`, `/usr/lib`, `$GOROOT`-style paths or `<frozen …>`;
- relative, or made relative by removing `repoRoot`;
- passes `isSafeSourceFile` from `@devlenshq/shared`.

Paths use `/` separators. Return `undefined` when no frame qualifies.

- [ ] **Step 1: Write the failing tests.** One test per format, each with a realistic two-frame trace where the first frame is library code and the second is app code:

```ts
test("python: skips site-packages, returns the app frame", () => {
  const st = `Traceback (most recent call last):
  File "/usr/lib/python3.12/site-packages/sqlalchemy/engine/base.py", line 1967, in _exec_single_context
  File "/srv/app/services/registration.py", line 42, in register_user
sqlalchemy.exc.IntegrityError: UNIQUE constraint failed: users.email`;
  expect(sourceFromStacktrace(st, "/srv/app")).toEqual({ file: "services/registration.py", line: 42 });
});
// Python note: the innermost frame is LAST, so take the last qualifying frame.
// java: "at com.acme.RegistrationService.register(RegistrationService.java:57)" → { file: "RegistrationService.java", line: 57 }
//   (Java frames carry only a file name, which is relative and therefore accepted).
// dotnet: "at Acme.Registration.Register() in /src/Acme/Registration.cs:line 31" with repoRoot "/src" → { file: "Acme/Registration.cs", line: 31 }
// go: "\t/home/ci/app/internal/register.go:88 +0x1d" after a "/usr/local/go/src/..." frame → { file: "internal/register.go", line: 88 }
// node: "    at registerUser (/app/src/register.ts:14:11)" after a node_modules frame → { file: "src/register.ts", line: 14 }
// ruby: "/app/app/models/user.rb:12:in `save!'" after a gems frame → { file: "app/models/user.rb", line: 12 }
// php: "#0 /var/www/src/Registration.php(23): App\\Db->insert()" with repoRoot "/var/www" → { file: "src/Registration.php", line: 23 }

test("absolute path outside repoRoot, or no repoRoot, is never returned", () => {
  expect(sourceFromStacktrace(`  File "/etc/app/x.py", line 3, in f`, "/srv/app")).toBeUndefined();
  expect(sourceFromStacktrace(`  File "/srv/app/x.py", line 3, in f`)).toBeUndefined();
});

test("garbage and empty input give undefined", () => {
  expect(sourceFromStacktrace("")).toBeUndefined();
  expect(sourceFromStacktrace("Error: boom")).toBeUndefined();
});
```

- [ ] **Step 2: Run** `pnpm --filter dashboard exec vitest run test/otlp-stack.test.ts`. Expected: FAIL, "Cannot find module '@/lib/otlp/stack'".
- [ ] **Step 3: Implement** `sourceFromStacktrace` in `lib/otlp/stack.ts`. Python takes the *last* qualifying frame (innermost last); every other format takes the *first* qualifying frame (innermost first).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(otlp): source locations from Python, Java, .NET, Go, Node, Ruby and PHP stack traces`.

---

### Task 2: Mapping OTLP spans to DevLens spans

**Files:**
- Create: `apps/dashboard/lib/otlp/types.ts`, `apps/dashboard/lib/otlp/map.ts`
- Test: `apps/dashboard/test/otlp-map.test.ts`

**Interfaces:**
- Consumes: `sourceFromStacktrace` (Task 1); `SpanSchema`, `Span` from `@devlenshq/shared`.
- Produces:

```ts
// types.ts: what both decoders produce (Task 3). Ids are lowercase hex ("" = none); times are nanosecond strings.
export type OtlpValue = string | number | boolean | null;
export type OtlpAttributes = Record<string, OtlpValue>;
export type OtlpEvent = { name: string; attributes: OtlpAttributes };
export type OtlpSpan = {
  traceId: string; spanId: string; parentSpanId: string; name: string;
  kind: number; // OTLP SpanKind: 0 unspecified, 1 internal, 2 server, 3 client, 4 producer, 5 consumer
  startTimeUnixNano: string; endTimeUnixNano: string;
  attributes: OtlpAttributes; events: OtlpEvent[];
  status: { code: number; message: string }; // 0 unset, 1 ok, 2 error
};
export type OtlpTracesRequest = { resourceSpans: { resource: OtlpAttributes; spans: OtlpSpan[] }[] };

// map.ts
export function mapOtlpRequest(req: OtlpTracesRequest): { spans: Span[]; rejected: number };
```

Mapping rules: follow the spec's table exactly. A few decisions the table leaves open:
- `durationMs` is `Number((end - start) / 1_000_000n)` with `BigInt`.
- A span with `end < start` is rejected.
- `startTime` is the ISO string of `start / 1_000_000n` milliseconds.
- `name` is cut to 200 characters, `errorMessage` to 8000, and attribute strings to 2000.
- `commitSha` is read from the resource (`vcs.ref.head.revision`, else `devlens.commit_sha`) and kept only if it matches `/^[0-9a-f]{40}$/`.
- `devlens.repo_root` from the resource is passed to `sourceFromStacktrace` and used to make `code.file.path` relative.
- Every result goes through `SpanSchema.safeParse`; a failure is counted as rejected.

- [ ] **Step 1: Write the failing tests** (build inputs with a small `otlpSpan(overrides)` helper in the test):

```ts
test("server HTTP span → http kind with method, path (no query) and status", () => {
  const { spans } = mapOtlpRequest(req([otlpSpan({ kind: 2, attributes: {
    "http.request.method": "POST", "url.path": "/api/register", "url.query": "email=a@b.c",
    "http.response.status_code": 409, "url.full": "https://x/api/register?email=a@b.c" } })]));
  expect(spans[0]).toMatchObject({ kind: "http", status: "ok", attributes: { method: "POST", path: "/api/register", httpStatus: 409 } });
  expect(JSON.stringify(spans[0])).not.toContain("a@b.c");
});
test("old semantic conventions map too (http.method, http.target, http.status_code)", …);
test("db span → database kind, model/operation kept, SQL text never stored", () => {
  // attributes: db.system.name "postgresql", db.collection.name "users", db.operation.name "INSERT",
  // db.query.text "INSERT INTO users (email) VALUES ('a@b.c')"
  expect(spans[0]).toMatchObject({ kind: "database", attributes: { model: "users", operation: "INSERT" } });
  expect(JSON.stringify(spans[0])).not.toMatch(/INSERT INTO|a@b\.c/);
});
test("internal span → function kind; no OTLP span is ever browser", …);
test("status code 2 → error, message from the exception event, source from its stacktrace", () => {
  // events: [{ name: "exception", attributes: { "exception.type": "IntegrityError",
  //   "exception.message": "UNIQUE constraint failed: users.email",
  //   "exception.stacktrace": <python trace with /srv/app/services/registration.py line 42> }] }
  // resource: { "devlens.repo_root": "/srv/app" }
  expect(spans[0]).toMatchObject({ status: "error", errorMessage: "IntegrityError: UNIQUE constraint failed: users.email",
    source: { file: "services/registration.py", line: 42 } });
});
test("code.file.path + code.line.number win over the stacktrace", …);
test("timing: start ISO in ms, duration from BigInt nanos, end before start rejected", …);
test("empty or all-zero parentSpanId makes a root", …);                      // Review Focus 4
test("overlong name and message are truncated, not rejected", …);             // Review Focus 5
test("commitSha only from a 40-hex resource revision", …);
test("unknown attributes, enduser.* and headers are dropped", …);
test("invalid ids are counted as rejected, the rest of the batch survives", () => {
  expect(mapOtlpRequest(req([otlpSpan({ spanId: "zz" }), otlpSpan()]))).toMatchObject({ rejected: 1, spans: [expect.anything()] });
});
```

- [ ] **Step 2: Run** `pnpm --filter dashboard exec vitest run test/otlp-map.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `types.ts` and `mapOtlpRequest` in `map.ts`, with one private `attr(attrs, ...keys)` helper that returns the first key present.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(otlp): map OpenTelemetry spans to DevLens spans through an allowlist`.

---

### Task 3: Decoding JSON and protobuf

**Files:**
- Create: `scripts/generate-otlp-proto.mjs`, `apps/dashboard/lib/otlp/otlp-proto.json` (generated), `apps/dashboard/lib/otlp/decode.ts`
- Modify: `apps/dashboard/package.json` (add `protobufjs` to dependencies)
- Test: `apps/dashboard/test/otlp-decode.test.ts`

**Interfaces:**
- Consumes: `OtlpTracesRequest` (Task 2).
- Produces:
  - `decodeOtlpJson(text: string): OtlpTracesRequest`
  - `decodeOtlpProtobuf(bytes: Uint8Array): OtlpTracesRequest`
  - `encodeExportResponse(rejected: number, message: string): Uint8Array`

  The decoders throw `OtlpDecodeError` on malformed input.

Generator: `scripts/generate-otlp-proto.mjs` downloads the four files below from `open-telemetry/opentelemetry-proto` at tag **v1.5.0**:
- `common/v1/common.proto`
- `resource/v1/resource.proto`
- `trace/v1/trace.proto`
- `collector/trace/v1/trace_service.proto`

It then loads them with `protobufjs`' `Root.load` and writes `root.toJSON()` to `otlp-proto.json`. That JSON is committed, so neither the build nor the runtime touches the network. Decoding uses `Root.fromJSON(descriptor).lookupType("opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest")`, then `toObject(msg, { longs: String, bytes: Array, defaults: true })`.

Both decoders normalize to `OtlpTracesRequest`:
- **Ids:** bytes become hex. JSON strings of 32 or 16 hex characters are kept; base64 that decodes to 16 or 8 bytes becomes hex. `""` stays `""`.
- **Attribute values:** `AnyValue` is flattened to string, number, boolean or `null`. Arrays and maps become `null`, so the mapping drops them.
- **Times:** become strings.

- [ ] **Step 1: Write the failing tests:**

```ts
test("JSON with hex ids decodes to the normalized shape", …);
test("JSON with base64 ids is converted to hex", () => {                      // Review Focus 1
  // spanId "AAECAwQFBgc=" → "0001020304050607"
});
test("nanosecond times above 2^53 survive exactly", () => {                   // Review Focus 3
  // startTimeUnixNano: 1764590000123456789 as a JSON *number* and as a string → "1764590000123456789"
});
test("protobuf round trip: encode a request with the descriptor, decode it, same result as JSON", …);
test("malformed JSON and garbage bytes throw OtlpDecodeError", …);
test("encodeExportResponse(0, '') is empty bytes; (3, 'x') decodes back to partialSuccess { rejectedSpans: 3 }", …);
```

- [ ] **Step 2: Run** `pnpm --filter dashboard exec vitest run test/otlp-decode.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the dependency** (`pnpm --filter dashboard add protobufjs`), write and run the generator (`node scripts/generate-otlp-proto.mjs`), then implement `decode.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS. JSON numbers above 2^53 lose precision in `JSON.parse`, so the JSON decoder must read the time fields from the raw text: replace them with strings before parsing, using a regex on `"(start|end)TimeUnixNano":\s*(\d+)`. Document why in TSDoc.
- [ ] **Step 5: Commit** `feat(otlp): decode OTLP/JSON and OTLP/protobuf (protobufjs, vendored v1.5.0 descriptor)`.

---

### Task 4: The endpoint

**Files:**
- Modify: `apps/dashboard/lib/ingest.ts`
  - export `findProjectByKey` and `toRow`;
  - replace `readBodyWithLimit` with an exported `readBodyBytes(req, max): Promise<Uint8Array | null>`;
  - `handleIngest` decodes the text itself, with no behaviour change.
- Create: `apps/dashboard/lib/otlp/ingest.ts`, `apps/dashboard/app/api/otlp/v1/traces/route.ts`
- Test: `apps/dashboard/test/otlp-ingest.test.ts`. It hits the real test database, like `test/ingest.test.ts`.

**Interfaces:**
- Consumes: Tasks 2 and 3; `allowSpans` from `@/lib/rate-limit`; `sanitizeSpan`.
- Produces: `handleOtlpIngest(req: Request): Promise<Response>`, and `POST /api/otlp/v1/traces`.

Order of checks, cheapest first, as in `handleIngest`:

| Check | Response |
|---|---|
| Content-Type not `application/json` or `application/x-protobuf` | 415 |
| Body over 1 MiB | 413 |
| `x-devlens-key` missing or unknown | 401 |
| `pk_…` key | 403 |
| Body won't decode | 400 |
| `allowSpans(projectId, mappedCount)` false | 429 with `Retry-After: 60` |
| Otherwise: sanitize, `createMany({ skipDuplicates: true })` | 200 |

The 200 body matches the request's format:
- JSON: `{"partialSuccess":{"rejectedSpans":n,"errorMessage":"…"}}`, or `{}` when nothing was rejected;
- protobuf: `encodeExportResponse` bytes, with `content-type: application/x-protobuf`.

Errors are JSON `{ error }`, as `/api/ingest` sends them.

- [ ] **Step 1: Write the failing tests:**

```ts
test("a JSON batch from the secret key is stored as server-secret spans", …);
test("the same batch as protobuf is stored identically and answered in protobuf", …);
test("415 for text/plain, 413 over 1 MiB, 401 unknown key, 403 public key, 400 garbage", …);
test("a 512-span batch within budget is accepted", …);                       // Review Focus 2
test("shares the 600/min budget with /api/ingest: 500 via /api/ingest, then 200 via OTLP → 429 with Retry-After: 60", …);
test("a partly invalid batch stores the valid spans and reports rejectedSpans", …);
test("re-sending a batch stores nothing new (duplicates skipped)", …);
test("/api/ingest still behaves exactly as before", () => { /* the existing ingest tests must still pass */ });
```

- [ ] **Step 2: Run** `pnpm --filter dashboard exec vitest run test/otlp-ingest.test.ts test/ingest.test.ts`. Expected: the new tests FAIL, the old ones PASS.
- [ ] **Step 3: Implement** the `lib/ingest.ts` exports, `handleOtlpIngest` and the route (`export const runtime = "nodejs"`; a comment that `proxy.ts` doesn't cover it, as for `/api/ingest`).
- [ ] **Step 4: Run** the same command. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(otlp): POST /api/otlp/v1/traces, shared limits and provenance`.

---

### Task 5: Fixtures from real instrumentation

**Files:**
- Create: `scripts/otlp-capture.mjs`, `apps/dashboard/test/fixtures/otlp/{python,go,java,node}.bin` (plus a `README.md` saying how each was recorded and with which library versions)
- Test: `apps/dashboard/test/otlp-fixtures.test.ts`

**Interfaces:**
- Consumes: `decodeOtlpProtobuf` and `mapOtlpRequest`.
- Produces: committed fixtures that the tests use.

`otlp-capture.mjs` listens on `127.0.0.1:4318`. It writes each `POST /v1/traces` body to the path given as its argument, answers 200, and exits. For each language, record one failing request against a tiny app that raises a unique-constraint error:
- Python: Flask + SQLAlchemy/SQLite;
- Go: `net/http` + `database/sql`/SQLite;
- Java: Spring Boot + JDBC/H2;
- Node: `@opentelemetry/sdk-node` + `pg` or `better-sqlite3`.

Set the exporter's `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` to the capture server, and set `OTEL_RESOURCE_ATTRIBUTES=devlens.repo_root=<app dir>`. The tiny apps are not committed; the README holds their source as code blocks.

- [ ] **Step 1: Record the four fixtures.** Then write the failing test: for each fixture, `mapOtlpRequest(decodeOtlpProtobuf(bytes))` must
  - contain one `http` span and one `database` span;
  - have the database span `status: "error"` with the driver's unique-constraint message;
  - have a `source` whose file ends with the app's own file name;
  - have no `rejected`;
  - contain no SQL text anywhere in the output (`not.toMatch(/INSERT INTO/i)`).
- [ ] **Step 2: Run** `pnpm --filter dashboard exec vitest run test/otlp-fixtures.test.ts`. Expected: it may FAIL on real-world gaps, such as semantic-convention names or stack formats Task 1 didn't anticipate.
- [ ] **Step 3: Fix** `map.ts` / `stack.ts` for each gap, adding a unit test to Task 1's or Task 2's file first. Record each gap in the fixtures README.
- [ ] **Step 4: Run** the full dashboard suite (`pnpm --filter dashboard test`). Expected: PASS.
- [ ] **Step 5: Commit** `test(otlp): real Python, Go, Java and Node exporter fixtures`.

---

### Task 6: End to end: browser SDK + a Python backend

**Files:**
- Create: `e2e/fixtures/python-otel/app.py`, `e2e/fixtures/python-otel/requirements.txt` (exact pinned versions), `e2e/fixtures/python-otel/static/index.html`, `e2e/otlp.spec.ts`
- Modify: `e2e/prepare.ts` (add `http://localhost:3104` to the Demo project's allowed origins), `playwright.config.ts` (start the Python app on 3104 only when `DEVLENS_E2E_PYTHON=1`)

**Interfaces:**
- Consumes: the endpoint (Task 4); the built `@devlenshq/sdk-browser` (`packages/sdk-browser/dist`, served by the Python app at `/sdk/`).

The Python app:
- is Flask with an in-memory SQLite `users` table that has a unique `email`;
- has OpenTelemetry auto-instrumentation for Flask and SQLAlchemy, exporting `http/protobuf` to the dashboard with the e2e secret key;
- serves a page that calls the browser SDK's `init` and `track("Register twice", …)`, posting the same email twice.

- [ ] **Step 1: Write the failing test.** `test.skip(!process.env.DEVLENS_E2E_PYTHON, "needs Python 3.12 + requirements.txt")`, so CI without Python stays green and says why. It clicks the button, logs in, opens the newest failed trace, and asserts:
  - the graph has nodes in the Browser, Server and Database lanes, in **one** trace;
  - `span-node-error` contains `users`;
  - the verdict names `app.py`.
- [ ] **Step 2: Run** `DEVLENS_E2E_PYTHON=1 <e2e runner> e2e/otlp.spec.ts`. Expected: FAIL until the app exists.
- [ ] **Step 3: Write** the Python app and the config changes.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run the full e2e suite without the flag. Expected: all PASS, with `otlp.spec.ts` skipped and its reason shown.
- [ ] **Step 5: Commit** `test(e2e): browser SDK + OpenTelemetry Python backend in one trace`.

---

### Task 7: Docs

**Files:**
- Create: `apps/dashboard/app/docs/other-languages/page.tsx`
- Modify:
  - `apps/dashboard/lib/docs-nav.ts`: add `{ href: "/docs/other-languages", title: "Other languages", … }` after "Quickstart";
  - `apps/dashboard/test/docs-nav.test.ts`: the order;
  - `apps/dashboard/app/docs/page.tsx`: the "What it works with" table, plus "Other languages" now supported;
  - `apps/dashboard/app/docs/troubleshooting/page.tsx`: OTLP responses;
  - `apps/dashboard/README.md`: a new "OpenTelemetry ingest" section with *How it works*, *Key files* and *Viva questions*;
  - `docs/architecture.md`: the ingest flow and trust boundary, plus the new endpoint in the keys table;
  - the spec's status line: "built".
- Test: `e2e/responsive.spec.ts`: add `/docs/other-languages` to `PUBLIC_PAGES`.

The page contains:
- the two environment variables, filled in with the real origin as the Quickstart does;
- minimal setups for Python (`opentelemetry-instrument`), Go (`otlptracehttp`) and Java (the agent jar), each with `OTEL_RESOURCE_ATTRIBUTES=devlens.repo_root=…,devlens.commit_sha=…`;
- how the browser SDK links to the backend;
- the mapping table in plain words, and what is never stored;
- how to silence noisy instrumentations.

- [ ] **Step 1: Update the docs-nav test** with the new order, then run it. Expected: FAIL.
- [ ] **Step 2: Write** the page and the other doc changes.
- [ ] **Step 3: Run** `pnpm --filter dashboard test`, and the e2e `demo.spec.ts` and `responsive.spec.ts`. Expected: PASS, with the new page fitting at 320–1440 px.
- [ ] **Step 4: Commit** `docs(otlp): other languages page, architecture and README`.
