/**
 * Short labels for nodes and edges: status chips, hop labels and what Prisma codes mean.
 *
 * A label is `null` when the span lacks the data: a wrong label sends a developer to the wrong
 * place.
 */
import type { StoredSpan } from "@devlenshq/shared";

/**
 * Short meanings of the Prisma error codes the demo and common apps hit, used in the
 * walk-through sentence. Unknown codes are shown as the bare code.
 */
export const PRISMA_MEANINGS: Record<string, string> = {
  P2002: "a unique constraint failed",
  P2003: "a foreign key constraint failed",
  P2025: "a record it needed was not found",
};

/**
 * The Prisma code at the start of an error message, or null. The Node SDK stores Prisma errors as
 * `"<code>: <reason>"`.
 */
export function prismaCode(message: string | undefined): string | null {
  return message?.match(/^(P\d{4}):/)?.[1] ?? null;
}

/**
 * The status chip for a node: the HTTP status if the span recorded one, else the Prisma code,
 * else `"error"` for a failed span, else `null` (a successful span with nothing to report).
 */
export function statusChip(span: StoredSpan): string | null {
  const { httpStatus } = span.attributes;
  if (typeof httpStatus === "number") return String(httpStatus);
  const code = prismaCode(span.errorMessage);
  if (code) return code;
  return span.status === "error" ? "error" : null;
}

/**
 * The label on the edge into `target`: `"POST /api/register → 409"` for a request,
 * `"DemoUser.create → P2002"` for a query, null for anything else.
 */
export function edgeLabel(target: StoredSpan): string | null {
  const { method, path, httpStatus, model, operation } = target.attributes;
  if (typeof method === "string" && typeof path === "string") {
    return `${method} ${path}` + (typeof httpStatus === "number" ? ` → ${httpStatus}` : "");
  }
  if (typeof model === "string" && typeof operation === "string") {
    const code = prismaCode(target.errorMessage);
    return `${model}.${operation}` + (code ? ` → ${code}` : "");
  }
  return null;
}
