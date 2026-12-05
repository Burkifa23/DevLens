"use client";

import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { newTraceIds } from "@/lib/live";
import type { TraceSummary } from "@/lib/traces";
import type { Verdict } from "@/lib/verdict";
import { cn } from "cn";
import { formatRelative, formatTime } from "@/lib/format";

// The trace list's rows (Task 8), moved into a client component in Task 14 so rows that arrive
// with a live refresh can be highlighted. The markup is unchanged.

/** "142 ms" under a second, "1.25 s" above. */
function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Failed / OK badge. Shown with an icon and a word, never colour alone
 * (see "Design tokens" in the README); red is reserved for errors.
 */
function StatusBadge({ hasError }: { hasError: boolean }) {
  // The same chip style as the status chips on graph nodes, so "failed" looks the same everywhere.
  return hasError ? (
    <span className="inline-flex items-center gap-1 rounded-md bg-status-error/15 px-1.5 py-0.5 text-xs font-medium text-status-error">
      <CircleX className="size-3.5" aria-hidden />
      Failed
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
      <CircleCheck className="size-3.5" aria-hidden />
      OK
    </span>
  );
}

/**
 * Where a failed trace broke, compactly: "DemoUser.create" plus its code chip. Nothing for OK
 * traces.
 */
function WhatBroke({ verdict }: { verdict: Verdict | undefined }) {
  if (!verdict) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="truncate font-mono text-xs">{verdict.name}</span>
      {verdict.badge && (
        <span className="shrink-0 rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs leading-none text-status-error">
          {verdict.badge}
        </span>
      )}
    </span>
  );
}

/**
 * The trace rows: a table from the `md` breakpoint up, stacked cards below it. Each whole row is
 * the link (a stretched link: the trace name's `::after` covers the row), and failed rows say
 * what broke, so triage doesn't mean opening every trace.
 *
 * @param verdicts trace id → where it broke (`traceVerdicts`), for the failed rows only
 */
export function TraceTable({
  projectId,
  traces,
  verdicts,
}: {
  projectId: string;
  traces: TraceSummary[];
  verdicts: Record<string, Verdict>;
}) {
  const href = (t: TraceSummary) => `/projects/${projectId}/traces/${t.traceId}`;

  // Which rows are new since the last render. Kept in state and updated during render (React's
  // "storing information from previous renders" pattern), so the first render highlights nothing
  // and each live refresh highlights only the traces it brought in.
  const ids = traces.map((t) => t.traceId);
  const key = ids.join(",");
  const [seen, setSeen] = useState({ key, ids, fresh: new Set<string>() });
  if (seen.key !== key) setSeen({ key, ids, fresh: newTraceIds(seen.ids, ids) });
  const fresh = seen.fresh;

  return (
    <>
      {/* Screen readers hear about new traces too; the highlight alone would be visual only. */}
      <p role="status" aria-live="polite" className="sr-only">
        {fresh.size > 0 ? `${fresh.size} new trace${fresh.size === 1 ? "" : "s"}` : ""}
      </p>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="border-b text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-4 font-medium">
              Status
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Trace
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              What broke
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Started
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              Duration
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Spans
            </th>
          </tr>
        </thead>
        <tbody>
          {traces.map((t) => (
            <tr
              key={t.traceId}
              className={cn(
                "relative border-b last:border-0 hover:bg-muted/50",
                fresh.has(t.traceId) && "devlens-row-new",
              )}
            >
              <td className="py-3 pr-4">
                <StatusBadge hasError={t.hasError} />
              </td>
              <td className="py-3 pr-4">
                <Link
                  href={href(t)}
                  className="font-medium no-underline after:absolute after:inset-0 after:rounded-[inherit] outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                >
                  {t.rootName}
                </Link>
              </td>
              <td className="max-w-64 py-3 pr-4">
                <WhatBroke verdict={verdicts[t.traceId]} />
              </td>
              <td className="py-3 pr-4 text-muted-foreground">
                <time
                  dateTime={t.startTime.toISOString()}
                  title={formatTime(t.startTime)}
                  suppressHydrationWarning
                >
                  {formatRelative(t.startTime)}
                </time>
              </td>
              <td className="py-3 pr-4 text-right tabular-nums">{formatDuration(t.durationMs)}</td>
              <td className="py-3 text-right tabular-nums">{t.spanCount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="grid gap-3 md:hidden">
        {traces.map((t) => (
          <li
            key={t.traceId}
            className={cn(
              "relative grid gap-1 rounded-lg border p-4 hover:bg-muted/50",
              fresh.has(t.traceId) && "devlens-row-new",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <StatusBadge hasError={t.hasError} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {formatDuration(t.durationMs)} · {t.spanCount} span{t.spanCount === 1 ? "" : "s"}
              </span>
            </div>
            <Link
              href={href(t)}
              className="font-medium no-underline after:absolute after:inset-0 after:rounded-[inherit] outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
            >
              {t.rootName}
            </Link>
            <WhatBroke verdict={verdicts[t.traceId]} />
            {/* Relative for scanning; the exact UTC time is in the title. Server and browser render a
                moment apart, so a minute boundary may differ: the warning is suppressed for that. */}
            <time
              dateTime={t.startTime.toISOString()}
              title={formatTime(t.startTime)}
              className="text-sm text-muted-foreground"
              suppressHydrationWarning
            >
              {formatRelative(t.startTime)}
            </time>
          </li>
        ))}
      </ul>
    </>
  );
}
