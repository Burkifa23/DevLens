import type { IngestSource, SpanKind, SpanStatus, StoredSpan } from "@devlenshq/shared";
import { prisma } from "@/lib/db";
import { verdictOf, type Verdict } from "@/lib/verdict";

/**
 * One row of the trace list. Computed from the trace's spans on every read:
 * there is no Trace table, a trace is just the spans sharing a `traceId`.
 */
export type TraceSummary = {
  traceId: string;
  /** Name of the earliest span, usually the user action that started the trace. */
  rootName: string;
  /** When the earliest span started. */
  startTime: Date;
  /** From the first span's start to the last span's end, in milliseconds. */
  durationMs: number;
  spanCount: number;
  /** True when any span in the trace has status "error". */
  hasError: boolean;
};

/** Options for {@link listTraces}. All come from the page's URL search params. */
export type ListTracesOptions = {
  /** Only traces with at least one failed span. */
  onlyErrors?: boolean;
  /** Case-insensitive text that must appear in at least one span name. */
  q?: string;
  /** Only traces that started before this time: the "Older" page. */
  before?: Date;
  /** Rows per page: default 50, at most 100. */
  limit?: number;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/**
 * Lists a project's traces, newest first. Callers must check ownership first.
 *
 * `$queryRaw` sends every value as a bound parameter, and the search text's LIKE wildcards are
 * escaped.
 *
 * Known limit: paging by start time can skip a trace when two start in the same millisecond on a
 * page boundary.
 */
export async function listTraces(
  projectId: string,
  opts: ListTracesOptions,
): Promise<TraceSummary[]> {
  // Clamped to 1–100 whatever the URL says, so one request can't ask for every row at once.
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const text = opts.q?.trim();
  // "%text%" matches the text anywhere in a name; the user's own %, _ and \ are escaped first.
  const pattern = text ? `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const before = opts.before ?? null;

  return prisma.$queryRaw<TraceSummary[]>`
    -- One row per trace: the spans are grouped by traceId and summarised.
    SELECT "traceId",
           -- Same rule as traceRoot (lib/trace-graph.ts): a parentless span first, then earliest.
           (array_agg("name"
              ORDER BY "parentSpanId" IS NULL DESC, "startTime", "id"))[1] AS "rootName",
           min("startTime") AS "startTime",
           -- From the first start to the last end (start + duration), in milliseconds.
           round(extract(epoch FROM max("startTime" + "durationMs" * interval '1 millisecond')
                                  - min("startTime")) * 1000)::int AS "durationMs",
           count(*)::int AS "spanCount",
           -- bool_or: true if any span in the group failed, so one error marks the whole trace.
           bool_or("status" = 'error') AS "hasError"
    FROM "Span"
    WHERE "projectId" = ${projectId}
    GROUP BY "traceId"
    -- HAVING filters whole traces (after grouping), not single spans. Each filter is off when its
    -- parameter is false or NULL.
    HAVING (${opts.onlyErrors ?? false}::boolean = false OR bool_or("status" = 'error'))
       AND (${pattern}::text IS NULL OR bool_or("name" ILIKE ${pattern}::text))
       AND (${before}::timestamp IS NULL OR min("startTime") < ${before}::timestamp)
    ORDER BY min("startTime") DESC, "traceId" DESC
    LIMIT ${limit}`;
}

/**
 * One trace's spans, oldest first. Filtering by `projectId` as well as `traceId` stops one project
 * from reading another's spans.
 */
export async function getTraceSpans(projectId: string, traceId: string): Promise<StoredSpan[]> {
  const rows = await prisma.span.findMany({
    where: { projectId, traceId },
    orderBy: [{ startTime: "asc" }, { id: "asc" }],
  });
  return rows.map(toStoredSpan);
}

/**
 * Where each of these traces broke. Traces that didn't fail are absent. Pass only the failed rows'
 * ids, to keep the query small.
 */
export async function traceVerdicts(
  projectId: string,
  traceIds: string[],
): Promise<Map<string, Verdict>> {
  if (traceIds.length === 0) return new Map();
  const rows = await prisma.span.findMany({
    where: { projectId, traceId: { in: traceIds } },
    orderBy: [{ startTime: "asc" }, { id: "asc" }],
  });
  const byTrace = Map.groupBy(rows.map(toStoredSpan), (s) => s.traceId);
  const verdicts = new Map<string, Verdict>();
  for (const [traceId, spans] of byTrace) {
    const verdict = verdictOf(spans);
    if (verdict) verdicts.set(traceId, verdict);
  }
  return verdicts;
}

/** The failed traces just newer and just older than `traceId` in the same project. */
export async function adjacentFailures(
  projectId: string,
  traceId: string,
): Promise<{ newer: string | null; older: string | null }> {
  const rows = await prisma.$queryRaw<Array<{ direction: "newer" | "older"; traceId: string }>>`
    WITH failed AS (
      SELECT "traceId", min("startTime") AS start
      FROM "Span"
      WHERE "projectId" = ${projectId}
      GROUP BY "traceId"
      HAVING bool_or("status" = 'error')
    ),
    this AS (
      SELECT min("startTime") AS start
      FROM "Span"
      WHERE "projectId" = ${projectId} AND "traceId" = ${traceId}
    )
    -- Row comparison (start, traceId) breaks ties between traces that started at the same moment.
    (SELECT 'newer' AS direction, f."traceId" FROM failed f, this
      WHERE (f.start, f."traceId") > (this.start, ${traceId}::text)
      ORDER BY f.start, f."traceId" LIMIT 1)
    UNION ALL
    (SELECT 'older' AS direction, f."traceId" FROM failed f, this
      WHERE (f.start, f."traceId") < (this.start, ${traceId}::text)
      ORDER BY f.start DESC, f."traceId" DESC LIMIT 1)`;
  return {
    newer: rows.find((r) => r.direction === "newer")?.traceId ?? null,
    older: rows.find((r) => r.direction === "older")?.traceId ?? null,
  };
}

/** One row of the "By failure" view: everything that broke in the same place, the same way. */
export type FailureGroup = Verdict & { count: number; lastSeen: Date; newestTraceId: string };

/**
 * Recent failures grouped by what broke, newest first. Looks at the latest `scan` failed traces, at
 * most 100.
 */
export async function listFailureGroups(projectId: string, scan = 200): Promise<FailureGroup[]> {
  const failed = await listTraces(projectId, { onlyErrors: true, limit: Math.min(scan, 100) });
  const verdicts = await traceVerdicts(
    projectId,
    failed.map((t) => t.traceId),
  );
  const groups = new Map<string, FailureGroup>();
  for (const trace of failed) {
    const verdict = verdicts.get(trace.traceId);
    if (!verdict) continue;
    // NUL as the separator: span names don't contain it in practice, so a name and a badge can't
    // run together into another group's key.
    const key = `${verdict.name}\u0000${verdict.badge ?? ""}`;
    const group = groups.get(key);
    if (group) {
      group.count += 1;
    } else {
      // The list is newest first, so the first trace seen for a group is its newest.
      groups.set(key, {
        ...verdict,
        count: 1,
        lastSeen: trace.startTime,
        newestTraceId: trace.traceId,
      });
    }
  }
  return [...groups.values()].sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
}

/**
 * When each project last received a trace (its latest span start); projects with none are absent.
 */
export async function lastTraceTimes(projectIds: string[]): Promise<Map<string, Date>> {
  if (projectIds.length === 0) return new Map();
  const rows = await prisma.span.groupBy({
    by: ["projectId"],
    where: { projectId: { in: projectIds } },
    _max: { startTime: true },
  });
  return new Map(rows.filter((r) => r._max.startTime).map((r) => [r.projectId, r._max.startTime!]));
}

/**
 * Failed traces per project since `since` (default: 24 hours ago). A trace counts once; projects
 * without failures are absent. Pass only the user's own projects.
 */
export async function failedTraceCounts(
  projectIds: string[],
  since: Date = new Date(Date.now() - 24 * 60 * 60 * 1000),
): Promise<Map<string, number>> {
  if (projectIds.length === 0) return new Map();
  const rows = await prisma.span.groupBy({
    by: ["projectId", "traceId"],
    where: { projectId: { in: projectIds }, status: "error", startTime: { gte: since } },
  });
  const counts = new Map<string, number>();
  for (const { projectId } of rows) counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
  return counts;
}

/** A database row as a `StoredSpan`. The casts are safe because ingest validated those fields. */
function toStoredSpan(r: Awaited<ReturnType<typeof prisma.span.findMany>>[number]): StoredSpan {
  return {
    id: r.id,
    traceId: r.traceId,
    ...(r.parentSpanId !== null && { parentSpanId: r.parentSpanId }),
    name: r.name,
    kind: r.kind as SpanKind,
    startTime: r.startTime.toISOString(),
    durationMs: r.durationMs,
    status: r.status as SpanStatus,
    ...(r.errorMessage !== null && { errorMessage: r.errorMessage }),
    ...(r.sourceFile !== null &&
      r.sourceLine !== null && { source: { file: r.sourceFile, line: r.sourceLine } }),
    attributes: r.attributes as StoredSpan["attributes"],
    ingestSource: r.ingestSource as IngestSource,
  };
}
