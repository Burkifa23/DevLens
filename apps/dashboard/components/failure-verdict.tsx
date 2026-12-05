import type { StoredSpan } from "@devlenshq/shared";
import { verdictOf } from "@/lib/verdict";

/**
 * The answer, in the page header, before any clicking: where the trace broke, the error, and the
 * recorded `file:line`, for example "Broke at DemoUser.create · P2002 Unique constraint failed on
 * the constraint: `DemoUser_email_key` · registration.ts:14". Built by `verdictOf` from the same
 * root cause the graph highlights, only from real span fields; renders nothing when the trace
 * didn't fail. A server component: it adds no JavaScript to the page.
 *
 * Screen readers get the same facts as one sentence (the visible pieces are separate chips,
 * which a reader would otherwise announce as fragments).
 */
export function FailureVerdict({ spans }: { spans: StoredSpan[] }) {
  const verdict = verdictOf(spans);
  if (!verdict) return null;
  const { name, badge, reason, where } = verdict;
  const sentence =
    [`Broke at ${name}`, badge, reason, where && `in ${where}`].filter(Boolean).join(", ") + ".";
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <span className="sr-only">{sentence}</span>
      <span aria-hidden className="text-status-error">
        Broke at
      </span>
      <strong aria-hidden className="min-w-0 font-semibold [overflow-wrap:anywhere]">
        {name}
      </strong>
      {badge && (
        <span
          aria-hidden
          className="rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs text-status-error"
        >
          {badge}
        </span>
      )}
      {reason && (
        <span aria-hidden className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
          {reason}
        </span>
      )}
      {where && (
        <span
          aria-hidden
          className="min-w-0 font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {where}
        </span>
      )}
    </p>
  );
}
