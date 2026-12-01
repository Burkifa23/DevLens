/**
 * Short labels the explorer shows on nodes and edges: status chips ("409", "P2002"), edge
 * labels ("POST /api/register → 409") and what known Prisma codes mean.
 *
 * Every label is built only from fields the span really has. The sanitizer keeps just
 * `method`, `path`, `httpStatus`, `model`, `operation` and `commitSha`, so those are the only
 * attributes read here. When the data isn't there, the label is `null`: the explorer shows
 * nothing rather than a guess, because a wrong label would send a developer to the wrong place.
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
 * The Prisma error code at the start of an error message, or `null`.
 * The node SDK's `prismaMessage` stores Prisma errors as `"<code>: <reason>"` (there is no
 * separate code attribute), so the code is read back from that prefix.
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
 * The label on the edge that leads into `target`:
 * - a request (`method` and `path`): `"POST /api/register"`, plus `" → 409"` when a status exists;
 * - a query (`model` and `operation`): `"DemoUser.create"`, plus `" → P2002"` on a Prisma error;
 * - anything else: `null`, so the edge has no label.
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
