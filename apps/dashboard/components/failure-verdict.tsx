import type { StoredSpan } from "@devlenshq/shared";
import { verdictOf } from "@/lib/verdict";

/**
 * Where the trace broke, in the page header: the failing span, its error and its `file:line`.
 * Renders nothing when the trace didn't fail.
 *
 * Screen readers get one sentence, because the visible chips would be read as fragments.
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
