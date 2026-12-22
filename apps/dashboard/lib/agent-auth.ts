/**
 * The first two checks of every agent API route: who is calling, and are they over the
 * limit. Server-only.
 */
import { noStoreJson } from "./context-query";
import { allowAgentRequest } from "./rate-limit";
import { projectForReadToken } from "./read-token";

/**
 * Resolves a read token to its project id, or returns the 401 or 429 to send. The project comes
 * from the token, never from the URL, so a token can't reach another project.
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
