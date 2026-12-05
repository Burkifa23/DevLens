import type { StoredSpan } from "@devlenshq/shared";
import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import {
  adjacentFailures,
  failedTraceCounts,
  getTraceSpans,
  lastTraceTimes,
  listFailureGroups,
  listTraces,
  traceVerdicts,
} from "@/lib/traces";

// Task 8 needs several separate traces (different trace ids, different times), so its
// sample traces live here rather than in fixtures/traces.ts, whose traces share one id.

/** A sample trace: its id plus its spans. */
type Fixture = { id: string; spans: StoredSpan[] };

const T0 = Date.parse("2026-11-23T10:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
/** Span id `n` as 16 hex characters (never all zero). */
const sid = (prefix: string, n: number) => `${prefix}${n.toString(16).padStart(15, "0")}`;

/** Builds a fixture whose spans form one parent → child chain, starting `offsetMs` after T0. */
function chain(
  traceId: string,
  offsetMs: number,
  spans: Array<Partial<StoredSpan> & Pick<StoredSpan, "name" | "kind" | "status" | "durationMs">>,
): Fixture {
  const p = traceId[0]!; // keeps span ids unique across fixtures
  return {
    id: traceId,
    spans: spans.map((s, i) => ({
      id: sid(p, i + 1),
      traceId,
      parentSpanId: i === 0 ? undefined : sid(p, i),
      startTime: at(offsetMs + i * 10),
      attributes: {},
      ingestSource: s.kind === "browser" ? "browser-public" : "server-secret",
      ...s,
    })),
  };
}

/** Duplicate-email registration (newer): the database insert fails. */
const failedRegistrationTrace = chain("a".repeat(32), 60_000, [
  { name: "Submit registration", kind: "browser", status: "error", durationMs: 120 },
  {
    name: "fetch POST /api/register",
    kind: "browser",
    status: "error",
    durationMs: 110,
    attributes: { httpStatus: 409 },
  },
  {
    name: "POST /api/register",
    kind: "http",
    status: "ok",
    durationMs: 90,
    attributes: { httpStatus: 409 },
  },
  { name: "RegistrationService.registerUser", kind: "function", status: "error", durationMs: 70 },
  {
    name: "DemoUser.create",
    kind: "database",
    status: "error",
    durationMs: 40,
    errorMessage: "Unique constraint failed on the fields: (`email`)",
    source: { file: "apps/demo-app/services/registration.ts", line: 14 },
    attributes: { model: "DemoUser", operation: "create" },
  },
]);

/** A successful page load (older): no errors anywhere. */
const okTrace = chain("b".repeat(32), 0, [
  { name: "Load stats", kind: "browser", status: "ok", durationMs: 80 },
  { name: "fetch GET /api/stats", kind: "browser", status: "ok", durationMs: 70 },
  { name: "GET /api/stats", kind: "http", status: "ok", durationMs: 50 },
]);

/** Inserts fixture spans for a project, converting StoredSpan fields to database columns. */
async function seedSpans(projectId: string, traces: Fixture[]): Promise<void> {
  await prisma.span.createMany({
    data: traces.flatMap((t) =>
      t.spans.map((s) => ({
        projectId,
        id: s.id,
        traceId: s.traceId,
        parentSpanId: s.parentSpanId ?? null,
        name: s.name,
        kind: s.kind,
        startTime: new Date(s.startTime),
        durationMs: s.durationMs,
        status: s.status,
        ingestSource: s.ingestSource,
        errorMessage: s.errorMessage ?? null,
        sourceFile: s.source?.file ?? null,
        sourceLine: s.source?.line ?? null,
        attributes: s.attributes,
      })),
    ),
  });
}

let projectId: string;
let otherProjectId: string;

beforeEach(async () => {
  const owner = await prisma.user.create({
    data: { email: "owner@devlens.test", passwordHash: "x" },
  });
  projectId = (await createProject(owner.id, "Demo", [])).project.id;
  otherProjectId = (await createProject(owner.id, "Other", [])).project.id;
});

test("summarizes and filters traces", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]);
  const all = await listTraces(projectId, {});
  expect(all.map((t) => t.traceId)).toEqual([failedRegistrationTrace.id, okTrace.id]);
  expect(all[0]).toMatchObject({ rootName: "Submit registration", spanCount: 5, hasError: true });
  expect(await listTraces(projectId, { onlyErrors: true })).toHaveLength(1);
  expect(await listTraces(projectId, { q: "demouser.create" })).toHaveLength(1);
});

test("rootName is the parentless span, even when a child starts in the same millisecond", async () => {
  // Browser roots and their first fetch usually share a millisecond; the child's id sorts first
  // here.
  const traceId = "c".repeat(32);
  const tied: Fixture = {
    id: traceId,
    spans: [
      {
        id: "f".repeat(16),
        traceId,
        name: "Generate report",
        kind: "browser",
        status: "error",
        durationMs: 200,
        startTime: at(0),
        attributes: {},
        ingestSource: "browser-public",
      },
      {
        id: "0".repeat(15) + "1",
        traceId,
        parentSpanId: "f".repeat(16),
        name: "fetch POST /api/report",
        kind: "browser",
        status: "error",
        durationMs: 200,
        startTime: at(0),
        attributes: {},
        ingestSource: "browser-public",
      },
    ],
  };
  await seedSpans(projectId, [tied]);
  expect((await listTraces(projectId, {}))[0]!.rootName).toBe("Generate report");
});

test("never leaks another project's spans", async () => {
  await seedSpans(otherProjectId, [okTrace]);
  expect(await getTraceSpans(projectId, okTrace.id)).toEqual([]);
  expect(await listTraces(projectId, {})).toEqual([]);
});

test("traceVerdicts says where each failed trace broke, only for this project's traces", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]);
  const ids = [failedRegistrationTrace.id, okTrace.id];
  const verdicts = await traceVerdicts(projectId, ids);
  expect(verdicts.get(failedRegistrationTrace.id)).toMatchObject({
    name: "DemoUser.create",
    where: "registration.ts:14",
  });
  expect(verdicts.has(okTrace.id)).toBe(false);
  expect((await traceVerdicts(otherProjectId, ids)).size).toBe(0);
  expect((await traceVerdicts(projectId, [])).size).toBe(0);
});

test("failedTraceCounts counts failed traces per project since a time", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]); // the failure starts at T0 + 60 s
  const counts = await failedTraceCounts([projectId, otherProjectId], new Date(T0));
  expect(counts.get(projectId)).toBe(1); // one failed trace, though four of its spans failed
  expect(counts.has(otherProjectId)).toBe(false);
  expect((await failedTraceCounts([projectId], new Date(T0 + 120_000))).size).toBe(0);
  expect((await failedTraceCounts([], new Date(T0))).size).toBe(0);
});

test("adjacentFailures finds the next newer and older failed trace, skipping OK ones", async () => {
  // Three failures 10 s apart with an OK trace between the first two, plus another project's
  // failure.
  const first = chain("c".repeat(32), 10_000, [
    { name: "First", kind: "browser", status: "error", durationMs: 5 },
  ]);
  const ok = chain("d".repeat(32), 15_000, [
    { name: "Fine", kind: "browser", status: "ok", durationMs: 5 },
  ]);
  const second = chain("e".repeat(32), 20_000, [
    { name: "Second", kind: "browser", status: "error", durationMs: 5 },
  ]);
  const third = chain("f".repeat(32), 30_000, [
    { name: "Third", kind: "browser", status: "error", durationMs: 5 },
  ]);
  const elsewhere = chain("9".repeat(32), 25_000, [
    { name: "Other", kind: "browser", status: "error", durationMs: 5 },
  ]);
  await seedSpans(projectId, [first, ok, second, third]);
  await seedSpans(otherProjectId, [elsewhere]);

  expect(await adjacentFailures(projectId, second.id)).toEqual({
    newer: third.id,
    older: first.id,
  });
  expect(await adjacentFailures(projectId, third.id)).toEqual({ newer: null, older: second.id });
  expect(await adjacentFailures(projectId, ok.id)).toEqual({ newer: second.id, older: first.id });
  // Not its trace.
  expect(await adjacentFailures(otherProjectId, second.id)).toEqual({ newer: null, older: null });
});

test("listFailureGroups: one row per thing that broke, with a count, the latest time and the newest trace", async () => {
  // Three failures of the same insert (one newer) and one different failure, plus an OK trace.
  const insert = (id: string, offset: number) =>
    chain(id, offset, [
      { name: "Submit registration", kind: "browser", status: "error", durationMs: 10 },
      {
        name: "DemoUser.create",
        kind: "database",
        status: "error",
        durationMs: 5,
        errorMessage: "P2002: Unique constraint failed",
        attributes: { model: "DemoUser", operation: "create" },
      },
    ]);
  const other = chain("4".repeat(32), 50_000, [
    {
      name: "Load stats",
      kind: "browser",
      status: "error",
      durationMs: 5,
      errorMessage: "TypeError: Failed to fetch",
    },
  ]);
  await seedSpans(projectId, [
    insert("1".repeat(32), 10_000),
    insert("2".repeat(32), 20_000),
    insert("3".repeat(32), 90_000),
    other,
    okTrace,
  ]);
  await seedSpans(otherProjectId, [insert("5".repeat(32), 99_000)]);

  const groups = await listFailureGroups(projectId);
  expect(groups).toEqual([
    expect.objectContaining({
      name: "DemoUser.create",
      badge: "P2002",
      count: 3,
      newestTraceId: "3".repeat(32),
    }),
    expect.objectContaining({
      name: "Load stats",
      badge: null,
      count: 1,
      newestTraceId: "4".repeat(32),
    }),
  ]);
  expect(groups[0]!.lastSeen).toEqual(new Date(T0 + 90_000));
});

test("lastTraceTimes: when each project last received a trace", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]);
  const times = await lastTraceTimes([projectId, otherProjectId]);
  expect(times.get(projectId)).toEqual(new Date(T0 + 60_000 + 40)); // the latest span start
  expect(times.has(otherProjectId)).toBe(false);
  expect((await lastTraceTimes([])).size).toBe(0);
});

// Beyond the plan's two tests: the summary maths, paging and search edge cases.

test("start time and duration cover the whole trace", async () => {
  await seedSpans(projectId, [failedRegistrationTrace]);
  const [t] = await listTraces(projectId, {});
  expect(t!.startTime).toEqual(new Date(T0 + 60_000));
  // Root starts at 0 ms and lasts 120 ms; the last span ends at 40 + 40 = 80 ms, so 120 wins.
  expect(t!.durationMs).toBe(120);
  expect(await listTraces(projectId, { q: "nothing matches" })).toEqual([]);
});

test("'Older' paging uses before, and limit is capped at 100", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]);
  const page1 = await listTraces(projectId, { limit: 1 });
  expect(page1.map((t) => t.traceId)).toEqual([failedRegistrationTrace.id]);
  const page2 = await listTraces(projectId, { limit: 1, before: page1[0]!.startTime });
  expect(page2.map((t) => t.traceId)).toEqual([okTrace.id]);
  expect(await listTraces(projectId, { limit: 1_000 })).toHaveLength(2); // capped, not rejected
});

test("search treats % and _ literally", async () => {
  await seedSpans(projectId, [okTrace, failedRegistrationTrace]);
  expect(await listTraces(projectId, { q: "%" })).toEqual([]);
  expect(await listTraces(projectId, { q: "_" })).toEqual([]);
});

test("getTraceSpans returns StoredSpans in start order, with provenance and source", async () => {
  await seedSpans(projectId, [failedRegistrationTrace, okTrace]);
  const spans = await getTraceSpans(projectId, failedRegistrationTrace.id);
  expect(spans).toEqual(failedRegistrationTrace.spans);
  expect(spans.at(-1)).toMatchObject({
    ingestSource: "server-secret",
    source: { file: "apps/demo-app/services/registration.ts", line: 14 },
  });
  expect(spans[0]).not.toHaveProperty("source");
});
