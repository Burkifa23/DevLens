import type { StoredSpan } from "@devlenshq/shared";
import { prismaCode } from "@/lib/span-labels";
import { failurePath } from "@/lib/trace-graph";

/**
 * The answer, in the page header, before any clicking: where the trace broke, the error, and the
 * recorded `file:line`, for example "Broke at DemoUser.create · P2002 Unique constraint failed on
 * the constraint: `DemoUser_email_key` · registration.ts:14". Built from the same root cause the
 * graph highlights (`failurePath`), only from real span fields; renders nothing when the trace
 * didn't fail. A server component: it adds no JavaScript to the page.
 */
export function FailureVerdict({ spans }: { spans: StoredSpan[] }) {
  const cause = failurePath(spans).at(-1);
  if (!cause) return null;
  const code = prismaCode(cause.errorMessage);
  const status = cause.attributes.httpStatus;
  // "P2002: reason" reads better as a code chip plus the reason.
  const reason = code ? cause.errorMessage!.slice(code.length + 1).trim() : cause.errorMessage;
  const badge = code ?? (typeof status === "number" ? String(status) : null);
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <span className="text-status-error">Broke at</span>
      <strong className="font-semibold">{cause.name}</strong>
      {badge && <span className="rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs text-status-error">{badge}</span>}
      {reason && <span className="min-w-0 break-words text-muted-foreground">{reason}</span>}
      {cause.source && (
        <span className="font-mono text-xs text-muted-foreground">
          {cause.source.file.split("/").pop()}:{cause.source.line}
        </span>
      )}
    </p>
  );
}
