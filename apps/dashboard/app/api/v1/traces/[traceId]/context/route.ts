import { authorizeAgent } from "@/lib/agent-auth";
import { buildContext } from "@/lib/context";
import { contextResponse, noStoreJson, parseContextQuery } from "@/lib/context-query";
import { prisma } from "@/lib/db";
import { getTraceSpans } from "@/lib/traces";

export const runtime = "nodejs";

const TRACE_ID = /^[0-9a-f]{32}$/;

/**
 * The same AI context as the dashboard's session route, for agents holding a read token.
 *
 * Another project's trace gets the same 404 as a made-up id. Adds an `X-DevLens-Trace-Path` header
 * so the MCP server can link to the trace.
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

  const project = await prisma.project.findUniqueOrThrow({
    where: { id: auth.projectId },
    select: { repoUrl: true },
  });
  const res = contextResponse(
    buildContext(spans, query.selectedIds, project.repoUrl),
    query.format,
  );
  // A header, so the body stays identical to the dashboard's export. A path, because behind a proxy
  // this server can't be sure of its public address.
  res.headers.set("X-DevLens-Trace-Path", `/projects/${auth.projectId}/traces/${traceId}`);
  return res;
}
