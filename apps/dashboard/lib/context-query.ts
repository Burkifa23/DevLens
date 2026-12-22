/**
 * Query-string rules shared by both context routes, so they accept the same selections. Server
 * only.
 */
import { contextMarkdown, type InvestigationContext } from "./context";

const SPAN_ID = /^[0-9a-f]{16}$/;
const MAX_SELECTED = 500;

/**
 * Validates `spans` and `format` for both context routes. Every selected id must be in
 * `traceSpanIds`, so a selection can never pull in another trace's span.
 */
export function parseContextQuery(
  url: URL,
  traceSpanIds: Set<string>,
): { ok: true; selectedIds?: string[]; format: "json" | "markdown" } | { ok: false } {
  const format = url.searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "markdown") return { ok: false };

  const raw = url.searchParams.get("spans");
  if (raw === null) return { ok: true, format };
  // Cheap length cap first, so a huge query string is rejected before it is split.
  if (raw === "" || raw.length > MAX_SELECTED * (16 + 1)) return { ok: false };
  const ids = [...new Set(raw.split(","))];
  if (ids.length > MAX_SELECTED || ids.some((id) => !SPAN_ID.test(id) || !traceSpanIds.has(id)))
    return { ok: false };
  return { ok: true, selectedIds: ids, format };
}

/** JSON that no browser or proxy cache may store: these endpoints return private trace data. */
export function noStoreJson(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}

/** The 200 response for a built context: the JSON itself, or the Copy prompt that wraps it. */
export function contextResponse(
  context: InvestigationContext,
  format: "json" | "markdown",
): Response {
  if (format === "json") return noStoreJson(context, 200);
  return new Response(contextMarkdown(context), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
