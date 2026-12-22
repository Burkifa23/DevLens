import { authorizeAgent } from "@/lib/agent-auth";
import { noStoreJson } from "@/lib/context-query";
import { listTraces } from "@/lib/traces";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;

/**
 * The newest traces in the read token's project, for the MCP server. Returns `projectId` so the
 * agent can link to them.
 */
export async function GET(req: Request) {
  const auth = await authorizeAgent(req);
  if ("response" in auth) return auth.response;

  const params = new URL(req.url).searchParams;
  const requested = Number(params.get("limit"));
  const limit =
    Number.isInteger(requested) && requested >= 1 && requested <= MAX_LIMIT
      ? requested
      : DEFAULT_LIMIT;
  const traces = await listTraces(auth.projectId, {
    onlyErrors: params.get("errors") === "1",
    limit,
  });
  return noStoreJson({ projectId: auth.projectId, traces }, 200);
}
