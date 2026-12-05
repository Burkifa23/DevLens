import Link from "next/link";
import { formatRelative, formatTime } from "@/lib/format";
import type { FailureGroup } from "@/lib/traces";

/**
 * The "By failure" view of a project's trace list: one row per thing that broke (root cause and
 * code), with how often and how recently, so five identical failures read as one bug. Each row
 * opens the newest trace of its group.
 */
export function FailureGroups({
  projectId,
  groups,
}: {
  projectId: string;
  groups: FailureGroup[];
}) {
  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        <p>Nothing has failed recently.</p>
      </div>
    );
  }
  const now = new Date();
  return (
    <ul aria-label="Failures, grouped by what broke" className="grid gap-3">
      {groups.map((g) => (
        <li
          key={`${g.name}:${g.badge ?? ""}`}
          className="relative grid gap-1 rounded-lg border p-4 hover:bg-muted/50"
        >
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <Link
              href={`/projects/${projectId}/traces/${g.newestTraceId}`}
              className="font-mono text-sm font-semibold no-underline after:absolute after:inset-0 after:rounded-[inherit] outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
            >
              {g.name}
            </Link>
            {g.badge && (
              <span className="rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs text-status-error">
                {g.badge}
              </span>
            )}
            <span className="ml-auto text-sm font-medium tabular-nums">
              {g.count} {g.count === 1 ? "time" : "times"}
            </span>
          </div>
          {g.reason && (
            <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {g.reason}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Last{" "}
            <time dateTime={g.lastSeen.toISOString()} title={formatTime(g.lastSeen)}>
              {formatRelative(g.lastSeen, now)}
            </time>
            {g.where && <span className="font-mono"> · {g.where}</span>} · opens the newest
          </p>
        </li>
      ))}
    </ul>
  );
}
