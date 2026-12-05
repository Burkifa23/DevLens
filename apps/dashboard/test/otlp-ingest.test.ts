import type { Span } from "@devlenshq/shared";
import { gzipSync } from "node:zlib";
import protobuf from "protobufjs";
import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { handleIngest } from "@/lib/ingest";
import proto from "@/lib/otlp/otlp-proto.json";
import { handleOtlpIngest } from "@/lib/otlp/ingest";
import { createProject } from "@/lib/projects";

let pk: string;
let sk: string;
let projectId: string;

// A fresh project per test (setup.ts empties the database), so the per-project rate limit starts at
// zero.
beforeEach(async () => {
  const owner = await prisma.user.create({
    data: { email: "owner@devlens.test", passwordHash: "x" },
  });
  const { project, secretKey } = await createProject(owner.id, "Demo", []);
  pk = project.publicKey;
  sk = secretKey;
  projectId = project.id;
});

const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
let counter = 0;
const nextSpanId = () => (++counter).toString(16).padStart(16, "0");
const T0 = BigInt(Date.parse("2026-12-01T10:00:00.000Z")) * BigInt(1_000_000);

/** One OTLP/JSON span: a failing database insert by default. */
function jsonSpan(o: { spanId?: string; name?: string } = {}) {
  return {
    traceId: TRACE,
    spanId: o.spanId ?? nextSpanId(),
    parentSpanId: "",
    name: o.name ?? "INSERT users",
    kind: 3,
    startTimeUnixNano: T0.toString(),
    endTimeUnixNano: (T0 + BigInt(5_000_000)).toString(),
    attributes: [
      { key: "db.system.name", value: { stringValue: "sqlite" } },
      { key: "db.collection.name", value: { stringValue: "users" } },
      {
        key: "db.query.text",
        value: { stringValue: "INSERT INTO users (email) VALUES ('a@b.c')" },
      },
    ],
    events: [],
    status: { code: 2, message: "UNIQUE constraint failed: users.email" },
  };
}
const jsonRequest = (spans: unknown[]) => ({
  resourceSpans: [{ resource: { attributes: [] }, scopeSpans: [{ spans }] }],
});

function post(body: BodyInit, contentType: string, key: string | null = sk): Request {
  const headers: Record<string, string> = { "content-type": contentType };
  if (key !== null) headers["x-devlens-key"] = key;
  return new Request("http://localhost:3000/api/otlp/v1/traces", { method: "POST", headers, body });
}
const postJson = (spans: unknown[], key: string | null = sk) =>
  post(JSON.stringify(jsonRequest(spans)), "application/json", key);

const root = protobuf.Root.fromJSON(proto.descriptor as protobuf.INamespace);
const Request_ = root.lookupType(
  "opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest",
);
const Response_ = root.lookupType(
  "opentelemetry.proto.collector.trace.v1.ExportTraceServiceResponse",
);
/** The same request as protobuf bytes (an ArrayBuffer, which `Request` accepts as a body). */
function protobufBody(spans: ReturnType<typeof jsonSpan>[]): ArrayBuffer {
  const request = jsonRequest(
    spans.map((s) => ({
      ...s,
      traceId: Buffer.from(s.traceId, "hex"),
      spanId: Buffer.from(s.spanId, "hex"),
      parentSpanId: Buffer.alloc(0),
    })),
  );
  const bytes = Request_.encode(Request_.fromObject(request)).finish();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

test("a JSON batch from the secret key is stored as server-secret spans, SQL text dropped", async () => {
  const res = await handleOtlpIngest(postJson([jsonSpan({ spanId: "00000000000000a1" })]));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({});
  const row = await prisma.span.findFirstOrThrow();
  expect(row).toMatchObject({
    projectId,
    id: "00000000000000a1",
    traceId: TRACE,
    kind: "database",
    status: "error",
    ingestSource: "server-secret",
    errorMessage: "UNIQUE constraint failed: users.email",
  });
  expect(row.startTime.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  expect(row.durationMs).toBe(5);
  expect(JSON.stringify(row.attributes)).not.toContain("INSERT INTO");
});

test("the same batch as protobuf is stored identically and answered in protobuf", async () => {
  const res = await handleOtlpIngest(
    post(protobufBody([jsonSpan({ spanId: "00000000000000b1" })]), "application/x-protobuf"),
  );
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/x-protobuf");
  expect((await res.arrayBuffer()).byteLength).toBe(0); // full success: an empty response message
  expect(await prisma.span.findFirstOrThrow()).toMatchObject({
    id: "00000000000000b1",
    kind: "database",
    ingestSource: "server-secret",
  });
});

test("415 for text/plain, 413 over 1 MiB, 401 unknown or missing key, 403 public key, 400 garbage", async () => {
  expect((await handleOtlpIngest(post("{}", "text/plain"))).status).toBe(415);
  expect(
    (await handleOtlpIngest(post("x".repeat(1024 * 1024 + 1), "application/json"))).status,
  ).toBe(413);
  expect((await handleOtlpIngest(postJson([jsonSpan()], "sk_nope"))).status).toBe(401);
  expect((await handleOtlpIngest(postJson([jsonSpan()], null))).status).toBe(401);
  expect((await handleOtlpIngest(postJson([jsonSpan()], pk))).status).toBe(403);
  expect((await handleOtlpIngest(post("{not json", "application/json"))).status).toBe(400);
  expect(
    (
      await handleOtlpIngest(
        post(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f]), "application/x-protobuf"),
      )
    ).status,
  ).toBe(400);
  expect(await prisma.span.count()).toBe(0);
});

test("content types with parameters are accepted (application/json; charset=utf-8)", async () => {
  expect(
    (
      await handleOtlpIngest(
        post(JSON.stringify(jsonRequest([jsonSpan()])), "application/json; charset=utf-8"),
      )
    ).status,
  ).toBe(200);
});

test("a 512-span batch within budget is accepted", async () => {
  const spans = Array.from({ length: 512 }, () => jsonSpan());
  const res = await handleOtlpIngest(postJson(spans));
  expect(res.status).toBe(200);
  expect(await prisma.span.count({ where: { projectId } })).toBe(512);
});

test("shares the 600/min budget with /api/ingest: 500 via /api/ingest, then 200 via OTLP → 429 with Retry-After: 60", async () => {
  const span: Span = {
    id: "0000000000000001",
    traceId: TRACE,
    name: "GET /",
    kind: "http",
    startTime: "2026-12-01T10:00:00.000Z",
    durationMs: 1,
    status: "ok",
    attributes: {},
  };
  const spans = Array.from({ length: 500 }, () => ({ ...span, id: nextSpanId() }));
  const ingest = await handleIngest(
    new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ key: sk, spans }),
    }),
  );
  expect(ingest.status).toBe(202);
  const res = await handleOtlpIngest(postJson(Array.from({ length: 200 }, () => jsonSpan())));
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("60");
  expect(await prisma.span.count({ where: { projectId } })).toBe(500);
});

test("a partly invalid batch stores the valid spans and reports rejectedSpans", async () => {
  const res = await handleOtlpIngest(
    postJson([jsonSpan(), jsonSpan({ spanId: "zz" }), jsonSpan({ name: "" })]),
  );
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    partialSuccess: { rejectedSpans: 2, errorMessage: expect.stringContaining("2 spans") },
  });
  expect(await prisma.span.count()).toBe(1);

  const pb = await handleOtlpIngest(
    post(protobufBody([jsonSpan(), jsonSpan({ name: "" })]), "application/x-protobuf"),
  );
  const decoded = Response_.toObject(Response_.decode(new Uint8Array(await pb.arrayBuffer())), {
    longs: Number,
  });
  expect(decoded.partialSuccess.rejectedSpans).toBe(1);
});

test("re-sending a batch stores nothing new (duplicates skipped)", async () => {
  const spans = [jsonSpan(), jsonSpan()];
  expect((await handleOtlpIngest(postJson(spans))).status).toBe(200);
  expect((await handleOtlpIngest(postJson(spans))).status).toBe(200);
  expect(await prisma.span.count()).toBe(2);
});

test("spans are sanitized on the way in (emails in messages redacted)", async () => {
  const span = {
    ...jsonSpan(),
    status: { code: 2, message: "duplicate key for alice@example.com" },
  };
  await handleOtlpIngest(postJson([span]));
  expect((await prisma.span.findFirstOrThrow()).errorMessage).not.toContain("alice@example.com");
});

test("gzip-compressed bodies (OTEL_EXPORTER_OTLP_COMPRESSION=gzip) are accepted; other encodings get 415", async () => {
  const gz = gzipSync(
    Buffer.from(JSON.stringify(jsonRequest([jsonSpan({ spanId: "00000000000000c1" })]))),
  );
  const req = new Request("http://localhost:3000/api/otlp/v1/traces", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-encoding": "gzip",
      "x-devlens-key": sk,
    },
    body: gz,
  });
  expect((await handleOtlpIngest(req)).status).toBe(200);
  expect(await prisma.span.findFirstOrThrow()).toMatchObject({ id: "00000000000000c1" });
  const br = new Request("http://localhost:3000/api/otlp/v1/traces", {
    method: "POST",
    headers: { "content-type": "application/json", "content-encoding": "br", "x-devlens-key": sk },
    body: "x",
  });
  expect((await handleOtlpIngest(br)).status).toBe(415);
});

test("a gzip body that expands past 1 MiB is refused with 413 (no zip bomb)", async () => {
  const bomb = gzipSync(Buffer.alloc(5 * 1024 * 1024, 0x20));
  const req = new Request("http://localhost:3000/api/otlp/v1/traces", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-encoding": "gzip",
      "x-devlens-key": sk,
    },
    body: bomb,
  });
  expect((await handleOtlpIngest(req)).status).toBe(413);
});

test("spans are counted as decoded, before mapping: ones that fail mapping still use the budget", async () => {
  // 601 spans that would all fail mapping (bad ids) are refused before any mapping work is done.
  const tooMany = await handleOtlpIngest(
    postJson(Array.from({ length: 601 }, () => jsonSpan({ spanId: "zz" }))),
  );
  expect(tooMany.status).toBe(413);
  // 600 unmappable spans use up the minute's budget, so the next span is rate-limited.
  expect(
    (
      await handleOtlpIngest(
        postJson(Array.from({ length: 600 }, () => jsonSpan({ spanId: "zz" }))),
      )
    ).status,
  ).toBe(200);
  expect((await handleOtlpIngest(postJson([jsonSpan()]))).status).toBe(429);
});

test("a batch with more spans than a minute's budget gets 413 (never retried forever), not 429", async () => {
  const res = await handleOtlpIngest(postJson(Array.from({ length: 601 }, () => jsonSpan())));
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({ error: expect.stringContaining("600") });
  expect(await prisma.span.count()).toBe(0);
});
