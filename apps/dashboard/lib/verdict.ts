import type { StoredSpan } from "@devlenshq/shared";
import { prismaCode } from "@/lib/span-labels";
import { failurePath } from "@/lib/trace-graph";

/**
 * Where a failed trace broke, in the words the trace page header and the trace list both show:
 * "Broke at DemoUser.create · P2002 · Unique constraint failed… · registration.ts:14".
 */
export type Verdict = {
  /** The root cause's span name (the end of `failurePath`). */
  name: string;
  /** Its Prisma code, else its HTTP status, else null: never an invented code. */
  badge: string | null;
  /** The error message, without the "P2002:" prefix when the badge already shows it. */
  reason: string | undefined;
  /** The recorded source as "file.ts:line" (file name only), when the SDK captured one. */
  where: string | undefined;
};

/**
 * Builds the verdict for one trace from real span fields only, or null when nothing failed.
 * The root cause is the same span the graph frames (`failurePath`), so list, header and graph
 * agree.
 */
export function verdictOf(spans: StoredSpan[]): Verdict | null {
  const cause = failurePath(spans).at(-1);
  if (!cause) return null;
  const code = prismaCode(cause.errorMessage);
  const status = cause.attributes.httpStatus;
  return {
    name: cause.name,
    badge: code ?? (typeof status === "number" ? String(status) : null),
    reason: code ? cause.errorMessage!.slice(code.length + 1).trim() : cause.errorMessage,
    where: cause.source && `${cause.source.file.split("/").pop()}:${cause.source.line}`,
  };
}
