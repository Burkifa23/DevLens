"use client";

import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { newTraceIds } from "@/lib/live";
import type { TraceSummary } from "@/lib/traces";
import { cn } from "cn";

// The trace list's rows (Task 8), moved into a client component in Task 14 so rows that arrive
// with a live refresh can be highlighted. The markup is unchanged.

/** "142 ms" under a second, "1.25 s" above. */
function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/** Server-rendered time in UTC, so it reads the same wherever the dashboard runs. */
function formatTime(d: Date): string {
  return `${d.toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "medium" })} UTC`;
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


/** The trace rows: a table from the `md` breakpoint up, stacked cards below it. */
export function TraceTable({ projectId, traces }: { projectId: string; traces: TraceSummary[] }) {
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
            <th scope="col" className="py-2 pr-4 font-medium">Status</th>
            <th scope="col" className="py-2 pr-4 font-medium">Trace</th>
            <th scope="col" className="py-2 pr-4 font-medium">Started</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">Duration</th>
            <th scope="col" className="py-2 text-right font-medium">Spans</th>
          </tr>
        </thead>
        <tbody>
          {traces.map((t) => (
            <tr key={t.traceId} className={cn("border-b last:border-0 hover:bg-muted/50", fresh.has(t.traceId) && "devlens-row-new")}>
              <td className="py-3 pr-4">
                <StatusBadge hasError={t.hasError} />
              </td>
              <td className="py-3 pr-4">
                <Link href={href(t)} className="font-medium underline underline-offset-4">
                  {t.rootName}
                </Link>
              </td>
              <td className="py-3 pr-4 text-muted-foreground">
                <time dateTime={t.startTime.toISOString()}>{formatTime(t.startTime)}</time>
              </td>
              <td className="py-3 pr-4 text-right tabular-nums">{formatDuration(t.durationMs)}</td>
              <td className="py-3 text-right tabular-nums">{t.spanCount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="grid gap-3 md:hidden">
        {traces.map((t) => (
          <li key={t.traceId} className={cn("grid gap-1 rounded-lg border p-4", fresh.has(t.traceId) && "devlens-row-new")}>
            <div className="flex items-center justify-between gap-2">
              <StatusBadge hasError={t.hasError} />
              <span className="text-sm tabular-nums text-muted-foreground">
                {formatDuration(t.durationMs)} · {t.spanCount} span{t.spanCount === 1 ? "" : "s"}
              </span>
            </div>
            <Link href={href(t)} className="font-medium underline underline-offset-4">
              {t.rootName}
            </Link>
            <time dateTime={t.startTime.toISOString()} className="text-sm text-muted-foreground">
              {formatTime(t.startTime)}
            </time>
          </li>
        ))}
      </ul>
    </>
  );
}
