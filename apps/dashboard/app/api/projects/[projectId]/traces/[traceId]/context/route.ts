import { auth } from "@/auth";
import { buildContext } from "@/lib/context";
import { contextResponse, noStoreJson, parseContextQuery } from "@/lib/context-query";
import { getOwnedProject } from "@/lib/projects";
import { getTraceSpans } from "@/lib/traces";

export const runtime = "nodejs";

const TRACE_ID = /^[0-9a-f]{32}$/;

/**
 * AI context for one trace, for a signed-in user: JSON, or a Markdown prompt with
 * `format=markdown`.
 *
 * Another owner's trace gets the same 404 as a missing one. Uses `auth()`, not `requireUserId()`,
 * because a fetch needs a status code, not a redirect. No CORS headers, so other sites can't read
 * the export with the user's cookies.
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
