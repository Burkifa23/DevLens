/**
 * The first two checks of every agent API route (Task 12): who is calling, and are they over the
 * limit. Server-only.
 */
import { noStoreJson } from "./context-query";
import { allowAgentRequest } from "./rate-limit";
import { projectForReadToken } from "./read-token";

/**
 * Resolves the read token in `Authorization` to its project, then counts the request against that
 * project's agent budget. Returns the project id, or the response to send instead:
 * 401 for a missing or unknown token, 429 (with `Retry-After`) when over 60/min.
 *
 * The project always comes from the token, never from the URL, so a token can only ever reach
 * its own project's data. The token itself is never echoed back.
 */
export async function authorizeAgent(
  req: Request,
): Promise<{ projectId: string } | { response: Response }> {
  const project = await projectForReadToken(req.headers.get("authorization"));
  if (!project) return { response: noStoreJson({ error: "Missing or invalid read token" }, 401) };
  const limit = allowAgentRequest(project.id);
  if (!limit.ok) {
    return {
      response: noStoreJson({ error: "Rate limit reached" }, 429, {
        "Retry-After": String(limit.retryAfterSeconds),
      }),
    };
  }
  return { projectId: project.id };
}
