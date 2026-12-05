import { expect, test } from "vitest";
import { mapOtlpRequest } from "@/lib/otlp/map";
import type { OtlpAttributes, OtlpSpan, OtlpTracesRequest } from "@/lib/otlp/types";

const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
// 2026-12-01T10:00:00.000Z in nanoseconds, as OTLP sends it (a string, beyond 2^53).
const T0 = "1796119200000000000";
const plus = (ms: number) => (BigInt(T0) + BigInt(ms) * BigInt(1_000_000)).toString();

/** A minimal valid server span; tests override what they need. */
function otlpSpan(o: Partial<OtlpSpan> = {}): OtlpSpan {
  return {
    traceId: TRACE,
    spanId: "00f067aa0ba902b7",
    parentSpanId: "",
    name: "POST /api/register",
    kind: 2,
    startTimeUnixNano: T0,
    endTimeUnixNano: plus(120),
    attributes: {},
    events: [],
    status: { code: 0, message: "" },
    ...o,
  };
}
const req = (spans: OtlpSpan[], resource: OtlpAttributes = {}): OtlpTracesRequest => ({
  resourceSpans: [{ resource, spans }],
});

test("server HTTP span → http kind with method, path (no query) and status", () => {
  const { spans, rejected } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: {
          "http.request.method": "POST",
          "url.path": "/api/register",
          "url.query": "email=a@b.c",
          "http.response.status_code": 409,
          "url.full": "https://x.test/api/register?email=a@b.c",
        },
      }),
    ]),
  );
  expect(rejected).toBe(0);
  expect(spans[0]).toMatchObject({
    id: "00f067aa0ba902b7",
    traceId: TRACE,
    kind: "http",
    status: "ok",
    attributes: { method: "POST", path: "/api/register", httpStatus: 409 },
  });
  expect(JSON.stringify(spans[0])).not.toContain("a@b.c");
});

test("old semantic conventions map too (http.method, http.target, http.status_code)", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: { "http.method": "GET", "http.target": "/users?id=7", "http.status_code": 200 },
      }),
    ]),
  );
  expect(spans[0]!.attributes).toEqual({ method: "GET", path: "/users", httpStatus: 200 });
});

test("a client HTTP span is http too; http.route is the fallback path", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        kind: 3,
        attributes: { "http.request.method": "GET", "http.route": "/users/:id" },
      }),
    ]),
  );
  expect(spans[0]).toMatchObject({
    kind: "http",
    attributes: { method: "GET", path: "/users/:id" },
  });
});

test("db span → database kind, model/operation kept, SQL text never stored", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        name: "INSERT users",
        kind: 3,
        attributes: {
          "db.system.name": "postgresql",
          "db.collection.name": "users",
          "db.operation.name": "INSERT",
          "db.query.text": "INSERT INTO users (email) VALUES ('a@b.c')",
        },
      }),
    ]),
  );
  expect(spans[0]).toMatchObject({
    kind: "database",
    attributes: { model: "users", operation: "INSERT" },
  });
  expect(JSON.stringify(spans[0])).not.toMatch(/INSERT INTO|a@b\.c/);
});

test("older db conventions (db.system, db.sql.table, db.operation, db.statement) map the same way", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: {
          "db.system": "sqlite",
          "db.sql.table": "users",
          "db.operation": "INSERT",
          "db.statement": "INSERT INTO users VALUES (1)",
        },
      }),
    ]),
  );
  expect(spans[0]).toMatchObject({
    kind: "database",
    attributes: { model: "users", operation: "INSERT" },
  });
  expect(JSON.stringify(spans[0])).not.toContain("VALUES");
});

test("internal span → function kind; no OTLP span is ever browser", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({ kind: 1, name: "register_user" }),
      otlpSpan({ kind: 0, spanId: "00f067aa0ba902b8" }),
    ]),
  );
  expect(spans.map((s) => s.kind)).toEqual(["function", "function"]);
});

test("status code 2 → error, message from the exception event, source from its stacktrace", () => {
  const stacktrace = `Traceback (most recent call last):
  File "/srv/app/services/registration.py", line 42, in register_user
  File "/usr/lib/python3.12/site-packages/sqlalchemy/engine/base.py", line 1967, in _exec
sqlalchemy.exc.IntegrityError: UNIQUE constraint failed: users.email`;
  const { spans } = mapOtlpRequest(
    req(
      [
        otlpSpan({
          status: { code: 2, message: "IntegrityError" },
          events: [
            {
              name: "exception",
              attributes: {
                "exception.type": "IntegrityError",
                "exception.message": "UNIQUE constraint failed: users.email",
                "exception.stacktrace": stacktrace,
              },
            },
          ],
        }),
      ],
      { "devlens.repo_root": "/srv/app" },
    ),
  );
  expect(spans[0]).toMatchObject({
    status: "error",
    errorMessage: "IntegrityError: UNIQUE constraint failed: users.email",
    source: { file: "services/registration.py", line: 42 },
  });
});

test("without an exception event, an error uses status.message, and no source is invented", () => {
  const { spans } = mapOtlpRequest(
    req([otlpSpan({ status: { code: 2, message: "upstream timed out" } })]),
  );
  expect(spans[0]).toMatchObject({ status: "error", errorMessage: "upstream timed out" });
  expect(spans[0]!.source).toBeUndefined();
});

test("code.file.path + code.line.number win over the stacktrace, made relative to devlens.repo_root", () => {
  const { spans } = mapOtlpRequest(
    req(
      [
        otlpSpan({
          attributes: { "code.file.path": "/srv/app/routes.py", "code.line.number": 10 },
          events: [
            {
              name: "exception",
              attributes: { "exception.stacktrace": `  File "/srv/app/other.py", line 3, in f` },
            },
          ],
        }),
      ],
      { "devlens.repo_root": "/srv/app" },
    ),
  );
  expect(spans[0]!.source).toEqual({ file: "routes.py", line: 10 });
  // The older names (code.filepath, code.lineno) work too.
  const old = mapOtlpRequest(
    req([otlpSpan({ attributes: { "code.filepath": "app/x.py", "code.lineno": 5 } })]),
  );
  expect(old.spans[0]!.source).toEqual({ file: "app/x.py", line: 5 });
});

test("timing: start ISO in ms, duration from BigInt nanos, end before start rejected", () => {
  const { spans, rejected } = mapOtlpRequest(
    req([
      otlpSpan({
        startTimeUnixNano: plus(0),
        endTimeUnixNano: (BigInt(plus(41)) + BigInt(999_999)).toString(),
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        startTimeUnixNano: plus(10),
        endTimeUnixNano: plus(5),
      }),
    ]),
  );
  expect(spans).toHaveLength(1);
  expect(rejected).toBe(1);
  expect(spans[0]).toMatchObject({ startTime: "2026-12-01T10:00:00.000Z", durationMs: 41 });
});

test("empty or all-zero parentSpanId makes a root", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({ parentSpanId: "" }),
      otlpSpan({ spanId: "00f067aa0ba902b8", parentSpanId: "0000000000000000" }),
    ]),
  );
  expect(spans.map((s) => s.parentSpanId)).toEqual([undefined, undefined]);
  const child = mapOtlpRequest(
    req([otlpSpan({ spanId: "00f067aa0ba902b9", parentSpanId: "00f067aa0ba902b7" })]),
  );
  expect(child.spans[0]!.parentSpanId).toBe("00f067aa0ba902b7");
});

test("overlong name and message are truncated, not rejected", () => {
  const { spans, rejected } = mapOtlpRequest(
    req([otlpSpan({ name: "x".repeat(500), status: { code: 2, message: "y".repeat(20_000) } })]),
  );
  expect(rejected).toBe(0);
  expect(spans[0]!.name).toHaveLength(200);
  expect(spans[0]!.errorMessage).toHaveLength(8000);
});

test("commitSha only from a 40-hex resource revision", () => {
  const sha = "a".repeat(40);
  expect(
    mapOtlpRequest(req([otlpSpan()], { "vcs.ref.head.revision": sha })).spans[0]!.attributes
      .commitSha,
  ).toBe(sha);
  expect(
    mapOtlpRequest(req([otlpSpan()], { "devlens.commit_sha": sha })).spans[0]!.attributes.commitSha,
  ).toBe(sha);
  expect(
    mapOtlpRequest(req([otlpSpan()], { "vcs.ref.head.revision": "main" })).spans[0]!.attributes
      .commitSha,
  ).toBeUndefined();
});

test("unknown attributes, enduser.* and headers are dropped", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: {
          "enduser.id": "alice",
          "user.email": "a@b.c",
          "http.request.header.authorization": "Bearer t",
          "custom.thing": "x",
          "http.request.method": "GET",
        },
      }),
    ]),
  );
  expect(spans[0]!.attributes).toEqual({ method: "GET" });
});

test("invalid ids are counted as rejected, the rest of the batch survives", () => {
  const result = mapOtlpRequest(req([otlpSpan({ spanId: "zz" }), otlpSpan()]));
  expect(result).toMatchObject({ rejected: 1, spans: [expect.anything()] });
});

test("spans from several resources are all mapped, each with its own resource", () => {
  const sha = "b".repeat(40);
  const result = mapOtlpRequest({
    resourceSpans: [
      { resource: {}, spans: [otlpSpan()] },
      {
        resource: { "devlens.commit_sha": sha },
        spans: [otlpSpan({ spanId: "00f067aa0ba902b8" })],
      },
    ],
  });
  expect(result.spans.map((s) => s.attributes.commitSha)).toEqual([undefined, sha]);
});

test("only the first line of an error message is kept: SQL, parameters and DETAIL lines carry values", () => {
  const message = `(sqlite3.IntegrityError) UNIQUE constraint failed: users.email
[SQL: INSERT INTO users (email) VALUES (?)]
[parameters: ('a@b.c',)]`;
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        status: { code: 2, message },
        events: [
          {
            name: "exception",
            attributes: {
              "exception.type": "sqlalchemy.exc.IntegrityError",
              "exception.message": message,
            },
          },
        ],
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        status: {
          code: 2,
          message:
            'duplicate key value violates unique constraint "users_email_key"\nDETAIL:  Key (email)=(a@b.c) already exists.',
        },
      }),
    ]),
  );
  expect(spans[0]!.errorMessage).toBe(
    "sqlalchemy.exc.IntegrityError: (sqlite3.IntegrityError) UNIQUE constraint failed: users.email",
  );
  expect(spans[1]!.errorMessage).toBe(
    'duplicate key value violates unique constraint "users_email_key"',
  );
  expect(JSON.stringify(spans)).not.toContain("a@b.c");
});

test("SQLAlchemy style: operation is its first word, the table comes from the statement, the statement is dropped", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        name: "INSERT app.db",
        kind: 3,
        attributes: {
          "db.system": "sqlite",
          "db.name": "app.db",
          "db.operation": "INSERT app.db",
          "db.statement": "INSERT INTO users (email) VALUES (?)",
        },
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        attributes: {
          "db.system": "postgresql",
          "db.statement": 'UPDATE "public"."accounts" SET balance = 5 WHERE id = 7',
        },
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b9",
        attributes: {
          "db.system": "mysql",
          "db.statement": "SELECT id FROM `orders` WHERE email = 'a@b.c'",
        },
      }),
      otlpSpan({
        spanId: "00f067aa0ba902ba",
        attributes: { "db.system": "sqlite", "db.statement": "PRAGMA table_info(users)" },
      }),
    ]),
  );
  expect(spans.map((s) => s.attributes)).toEqual([
    { model: "users", operation: "INSERT" },
    { model: "accounts", operation: "UPDATE" },
    { model: "orders", operation: "SELECT" },
    {},
  ]);
  expect(JSON.stringify(spans)).not.toMatch(/VALUES|balance|a@b\.c|WHERE/);
});

test("quoted values in SQL error messages are hidden; ordinary quoted names elsewhere are kept", () => {
  const h2 = `org.h2.jdbc.JdbcSQLIntegrityConstraintViolationException: Unique index or primary key violation: "PUBLIC.CONSTRAINT_INDEX_4 ON PUBLIC.USERS(EMAIL NULLS FIRST) VALUES ( /* 2 */ 'alice@example.com' )"; SQL statement:`;
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({ attributes: { "db.system": "h2" }, status: { code: 2, message: h2 } }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        status: { code: 2, message: "Duplicate entry 'Alice Smith' for key 'users.name'" },
      }),
      otlpSpan({ spanId: "00f067aa0ba902b9", status: { code: 2, message: "KeyError: 'email'" } }),
    ]),
  );
  expect(spans[0]!.errorMessage).toContain("VALUES ( /* 2 */ '…' )");
  expect(spans[1]!.errorMessage).toBe("Duplicate entry '…' for key '…'");
  expect(spans[2]!.errorMessage).toBe("KeyError: 'email'");
  expect(JSON.stringify(spans)).not.toMatch(/alice|Alice Smith/);
});

test("a hostile 1 MiB SQL error message is handled quickly", () => {
  const message = "SQL '" + "\\'".repeat(500_000);
  const started = performance.now();
  mapOtlpRequest(
    req([otlpSpan({ attributes: { "db.system": "sqlite" }, status: { code: 2, message } })]),
  );
  expect(performance.now() - started).toBeLessThan(200);
});

test("out-of-range numbers reject only that span: absurd times, durations over 2^31 ms, line numbers over 2^31-1", () => {
  const ok = otlpSpan({ spanId: "00f067aa0ba902c1" });
  const result = mapOtlpRequest(
    req([
      ok,
      otlpSpan({
        spanId: "00f067aa0ba902c2",
        startTimeUnixNano: "99999999999999999999999",
        endTimeUnixNano: "99999999999999999999999",
      }),
      otlpSpan({
        spanId: "00f067aa0ba902c3",
        startTimeUnixNano: "1000000",
        endTimeUnixNano: plus(0),
      }),
    ]),
  );
  expect(result).toMatchObject({ rejected: 2, spans: [{ id: "00f067aa0ba902c1" }] });
  // A line number too big for the database: the source is dropped, the span kept.
  const big = mapOtlpRequest(
    req([otlpSpan({ attributes: { "code.filepath": "app/x.py", "code.lineno": 2 ** 31 } })]),
  );
  expect(big.spans[0]!.source).toBeUndefined();
});

test("a bare file name (no directory, e.g. a Java frame) is shown but never becomes a GitHub link", () => {
  const sha = "c".repeat(40);
  const stacktrace = "x\n\tat com.acme.RegistrationService.register(RegistrationService.java:57)";
  const { spans } = mapOtlpRequest(
    req(
      [
        otlpSpan({
          status: { code: 2, message: "boom" },
          events: [{ name: "exception", attributes: { "exception.stacktrace": stacktrace } }],
        }),
        otlpSpan({
          spanId: "00f067aa0ba902b8",
          status: { code: 2, message: "boom" },
          attributes: { "code.filepath": "/srv/app/svc/x.py", "code.lineno": 4 },
        }),
      ],
      { "devlens.commit_sha": sha, "devlens.repo_root": "/srv/app" },
    ),
  );
  expect(spans[0]).toMatchObject({ source: { file: "RegistrationService.java", line: 57 } });
  expect(spans[0]!.attributes.commitSha).toBeUndefined(); // no commit, so no link can be built
  expect(spans[1]).toMatchObject({
    source: { file: "svc/x.py", line: 4 },
    attributes: { commitSha: sha },
  });
});

test("database span names that hold a statement are replaced by operation and table", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        name: "INSERT INTO users (email) VALUES ('a@b.c')",
        attributes: {
          "db.system": "mysql",
          "db.statement": "INSERT INTO users (email) VALUES ('a@b.c')",
        },
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        name: "SELECT shop",
        attributes: {
          "db.system": "postgresql",
          "db.operation.name": "SELECT",
          "db.collection.name": "orders",
        },
      }),
    ]),
  );
  expect(spans.map((s) => s.name)).toEqual(["INSERT users", "SELECT orders"]);
  expect(JSON.stringify(spans)).not.toContain("a@b.c");
});

test("Postgres: a double-quoted value after a colon is hidden, a quoted constraint name is kept", () => {
  const { spans } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: { "db.system": "postgresql" },
        status: { code: 2, message: 'invalid input syntax for type integer: "Alice Smith"' },
      }),
      otlpSpan({
        spanId: "00f067aa0ba902b8",
        attributes: { "db.system": "postgresql" },
        status: {
          code: 2,
          message: 'duplicate key value violates unique constraint "users_email_key"',
        },
      }),
    ]),
  );
  expect(spans[0]!.errorMessage).toBe('invalid input syntax for type integer: "…"');
  expect(spans[1]!.errorMessage).toBe(
    'duplicate key value violates unique constraint "users_email_key"',
  );
});

test("any line break ends the first line (\\r, U+2028, U+2029, U+0085), not only \\n", () => {
  for (const br of ["\r", "\u2028", "\u2029", "\u0085"]) {
    const { spans } = mapOtlpRequest(
      req([otlpSpan({ status: { code: 2, message: `boom${br}[parameters: ('a@b.c',)]` } })]),
    );
    expect(spans[0]!.errorMessage).toBe("boom");
  }
});

test("a source path over 500 characters drops the source, not the span", () => {
  const { spans, rejected } = mapOtlpRequest(
    req([
      otlpSpan({
        attributes: { "code.filepath": `app/${"d/".repeat(300)}x.py`, "code.lineno": 3 },
      }),
    ]),
  );
  expect(rejected).toBe(0);
  expect(spans[0]!.source).toBeUndefined();
});

test("a long OpenTelemetry span name is cut at 200 without splitting an emoji", () => {
  const { spans } = mapOtlpRequest(req([otlpSpan({ name: "x".repeat(199) + "😀 more" })]));
  expect(spans[0].name).toBe("x".repeat(199));
});
