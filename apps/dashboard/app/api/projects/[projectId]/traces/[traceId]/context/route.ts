import { auth } from "@/auth";
import { buildContext, contextMarkdown } from "@/lib/context";
import { getOwnedProject } from "@/lib/projects";
import { getTraceSpans } from "@/lib/traces";

export const runtime = "nodejs";

const SPAN_ID = /^[0-9a-f]{16}$/;
const TRACE_ID = /^[0-9a-f]{32}$/;
const MAX_SELECTED = 500;

/** JSON response that no browser or proxy cache may store: the export holds private trace data. */
function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * `GET /api/projects/:projectId/traces/:traceId/context?spans=id1,id2&format=markdown`: the AI
 * investigation context for one trace. "Download JSON" (and the future MCP server) gets the JSON;
 * "Copy context for AI" adds `format=markdown` and gets a prompt that wraps that same JSON.
 *
 * Checks run in this order, so nothing about a trace leaks before the caller is allowed to see it:
 * 1. Signed in? Otherwise JSON 401. This uses `auth()` directly, not `requireUserId()`, because
 *    a fetch call needs a status code, not a redirect to the login page.
 * 2. Owns the project? Otherwise 404, the same as a project that doesn't exist.
 * 3. Load exactly this project's trace. No spans → 404.
 * 4. If `spans` is present, every id must be a 16-hex span id from *this* trace (at most 500
 *    unique ids). Otherwise 400. An id from another trace or project is rejected, so a
 *    selection can never pull in data the trace doesn't contain.
 *
 * 5. `format` must be absent, `json` or `markdown`. Otherwise 400.
 *
 * The repo URL comes from the project record, never from the caller, and so does provenance.
 * No CORS headers are sent, so other websites can't read the export with the user's cookies.
 */
export async function GET(req: Request, { params }: { params: Promise<{ projectId: string; traceId: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) return json({ error: "Not signed in" }, 401);

  const { projectId, traceId } = await params;
  const project = await getOwnedProject(userId, projectId);
  if (!project || !TRACE_ID.test(traceId)) return json({ error: "Trace not found" }, 404);

  const spans = await getTraceSpans(project.id, traceId);
  if (spans.length === 0) return json({ error: "Trace not found" }, 404);

  let selectedIds: string[] | undefined;
  const raw = new URL(req.url).searchParams.get("spans");
  if (raw !== null) {
    // Cheap length cap first, so a huge query string is rejected before it is split.
    if (raw === "" || raw.length > MAX_SELECTED * (16 + 1)) return json({ error: "Invalid span selection" }, 400);
    const ids = [...new Set(raw.split(","))];
    const inTrace = new Set(spans.map((s) => s.id));
    if (ids.length > MAX_SELECTED || ids.some((id) => !SPAN_ID.test(id) || !inTrace.has(id))) {
      return json({ error: "Invalid span selection" }, 400);
    }
    selectedIds = ids;
  }

  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "markdown") return json({ error: "Unknown format" }, 400);

  const context = buildContext(spans, selectedIds, project.repoUrl);
  if (format === "json") return json(context, 200);
  return new Response(contextMarkdown(context), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
