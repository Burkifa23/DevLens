import { authorizeAgent } from "@/lib/agent-auth";
import { buildContext } from "@/lib/context";
import { contextResponse, noStoreJson, parseContextQuery } from "@/lib/context-query";
import { prisma } from "@/lib/db";
import { getTraceSpans } from "@/lib/traces";

export const runtime = "nodejs";

const TRACE_ID = /^[0-9a-f]{32}$/;

/**
 * `GET /api/v1/traces/:traceId/context?format=json|markdown&spans=…` (Task 12): the same AI context
 * as the dashboard's session route, for AI agents (the MCP server's `get_trace_context`).
 *
 * Checks, in order: read token (401) → rate limit (429) → the trace exists *in the token's project*
 * (404, the same answer for another project's real trace as for a made-up id) → `spans`/`format`
 * via the shared `parseContextQuery` (400). Body, headers and status codes otherwise match the
 * session route exactly, because both return `contextResponse(buildContext(...))`.
 */
export async function GET(req: Request, { params }: { params: Promise<{ traceId: string }> }) {
  const auth = await authorizeAgent(req);
  if ("response" in auth) return auth.response;

  const { traceId } = await params;
  if (!TRACE_ID.test(traceId)) return noStoreJson({ error: "Trace not found" }, 404);
  const spans = await getTraceSpans(auth.projectId, traceId);
  if (spans.length === 0) return noStoreJson({ error: "Trace not found" }, 404);

  const query = parseContextQuery(new URL(req.url), new Set(spans.map((s) => s.id)));
  if (!query.ok) return noStoreJson({ error: "Invalid span selection or format" }, 400);

  const project = await prisma.project.findUniqueOrThrow({ where: { id: auth.projectId }, select: { repoUrl: true } });
  return contextResponse(buildContext(spans, query.selectedIds, project.repoUrl), query.format);
}
