import { auth } from "@/auth";
import { buildContext } from "@/lib/context";
import { contextResponse, noStoreJson, parseContextQuery } from "@/lib/context-query";
import { getOwnedProject } from "@/lib/projects";
import { getTraceSpans } from "@/lib/traces";

export const runtime = "nodejs";

const TRACE_ID = /^[0-9a-f]{32}$/;

/**
 * `GET /api/projects/:projectId/traces/:traceId/context?spans=id1,id2&format=markdown`: the AI
 * investigation context for one trace, for a signed-in dashboard user. "Download JSON" gets the
 * JSON; "Copy … for AI" adds `format=markdown` and gets a prompt that wraps that same JSON.
 * (Agents use the token-authenticated twin, `/api/v1/traces/:traceId/context`, Task 12.)
 *
 * Checks run in this order, so nothing about a trace leaks before the caller is allowed to see it:
 * 1. Signed in? Otherwise JSON 401. This uses `auth()` directly, not `requireUserId()`, because
 *    a fetch call needs a status code, not a redirect to the login page.
 * 2. Owns the project? Otherwise 404, the same as a project that doesn't exist.
 * 3. Load exactly this project's trace. No spans → 404.
 * 4. `spans` and `format` must pass `parseContextQuery` (lib/context-query.ts, shared with the
 *    agent route): every selected id a 16-hex span id from *this* trace, at most 500; format
 *    absent, `json` or `markdown`. Otherwise 400. An id from another trace or project is
 *    rejected, so a selection can never pull in data the trace doesn't contain.
 *
 * The repo URL comes from the project record, never from the caller, and so does provenance.
 * No CORS headers are sent, so other websites can't read the export with the user's cookies.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ projectId: string; traceId: string }> },
) {
  const userId = (await auth())?.user?.id;
  if (!userId) return noStoreJson({ error: "Not signed in" }, 401);

  const { projectId, traceId } = await params;
  const project = await getOwnedProject(userId, projectId);
  if (!project || !TRACE_ID.test(traceId)) return noStoreJson({ error: "Trace not found" }, 404);

  const spans = await getTraceSpans(project.id, traceId);
  if (spans.length === 0) return noStoreJson({ error: "Trace not found" }, 404);

  const query = parseContextQuery(new URL(req.url), new Set(spans.map((s) => s.id)));
  if (!query.ok) return noStoreJson({ error: "Invalid span selection or format" }, 400);

  return contextResponse(buildContext(spans, query.selectedIds, project.repoUrl), query.format);
}
