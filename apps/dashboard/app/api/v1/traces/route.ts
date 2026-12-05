import { authorizeAgent } from "@/lib/agent-auth";
import { noStoreJson } from "@/lib/context-query";
import { listTraces } from "@/lib/traces";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;

/**
 * `GET /api/v1/traces?errors=1&limit=N` (Task 12): the token's project's traces, newest first,
 * for AI agents (the MCP server's `list_failed_traces`).
 *
 * Auth is `Authorization: Bearer rt_…` only (see lib/agent-auth.ts): 401 without a valid token,
 * 429 over 60 requests/min. `limit` is 1–20, anything else falls back to 10. The body includes
 * `projectId` so the agent can build links to the dashboard's trace page.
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
