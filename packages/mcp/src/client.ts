/**
 * HTTP client for the dashboard's agent API (Task 12), used by the MCP tools (Task 13).
 *
 * It never throws: every outcome is a `Result`, so a tool can always answer the agent with a
 * clear message instead of crashing the MCP server. The read token travels only in the
 * `Authorization` header, never in a URL or a message.
 */

/** Success with a value, or failure with a message that is safe to show the agent. */
export type Result<T> = { ok: true; value: T } | { ok: false; message: string };

/** One row of `GET /api/v1/traces` (Task 8's `TraceSummary`, as JSON). */
export type TraceRow = {
  traceId: string;
  rootName: string;
  startTime: string;
  durationMs: number;
  spanCount: number;
};

/** What the MCP tools need from DevLens. */
export type DevLensClient = {
  /** The dashboard address without trailing slashes, for building links. */
  baseUrl: string;
  listFailedTraces(limit: number): Promise<Result<{ projectId: string; traces: TraceRow[] }>>;
  /** The context text unchanged, plus the trace's dashboard URL when DevLens gave a valid path. */
  getTraceContext(
    traceId: string,
    format: "markdown" | "json",
  ): Promise<Result<{ text: string; url?: string }>>;
};

/**
 * The only path shape accepted from the `X-DevLens-Trace-Path` header. Anything else (a full URL,
 * `..`, `//host`) is ignored, so a link the agent shows can only ever point into DEVLENS_URL.
 */
const TRACE_PATH = /^\/projects\/[A-Za-z0-9_-]+\/traces\/[0-9a-f]{32}$/;

/** Fixed messages per status, so agents (and users) see the same explanation every time. */
const STATUS_MESSAGES: Record<number, string> = {
  401: "Read token rejected. Create a new one in the project's Keys & settings page.",
  404: "Trace not found in this project.",
  429: "DevLens rate limit reached, try again in a minute.",
};

/**
 * Creates a client for one dashboard and one read token.
 * `fetch` is injectable so tests can check exact URLs and headers without a server.
 */
export function createDevLensClient(opts: {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): DevLensClient {
  const baseUrl = opts.baseUrl.replace(/\/+$/, "");
  const fetchFn = opts.fetch ?? fetch;
  // A dashboard that accepts the connection but never answers would otherwise hang the agent's
  // tool call forever; after this long it gets "Couldn't reach DevLens" instead.
  const timeoutMs = opts.timeoutMs ?? 10_000;

  /**
   * GETs `path` from the agent API and returns the body text, or the message to show instead.
   * `notFound` overrides the 404 message: on the trace list a 404 can only mean DEVLENS_URL
   * points somewhere that isn't a DevLens dashboard.
   */
  async function get(
    path: string,
    notFound?: string,
  ): Promise<Result<{ text: string; headers: Headers }>> {
    try {
      const res = await fetchFn(`${baseUrl}${path}`, {
        headers: { authorization: `Bearer ${opts.token}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404 && notFound) return { ok: false, message: notFound };
      if (!res.ok)
        return {
          ok: false,
          message: STATUS_MESSAGES[res.status] ?? `DevLens returned HTTP ${res.status}.`,
        };
      return { ok: true, value: { text: await res.text(), headers: res.headers } };
    } catch {
      return { ok: false, message: `Couldn't reach DevLens at ${baseUrl}.` };
    }
  }

  return {
    baseUrl,
    async listFailedTraces(limit) {
      const result = await get(
        `/api/v1/traces?errors=1&limit=${limit}`,
        `No DevLens agent API at ${baseUrl}. Check DEVLENS_URL.`,
      );
      if (!result.ok) return result;
      // A 200 that isn't our JSON (an HTML page, a proxy) means DEVLENS_URL is wrong.
      try {
        const body = JSON.parse(result.value.text);
        if (typeof body?.projectId === "string" && Array.isArray(body.traces))
          return { ok: true, value: body };
      } catch {
        // fall through to the same message
      }
      return { ok: false, message: `Unexpected response from ${baseUrl}. Check DEVLENS_URL.` };
    },
    async getTraceContext(traceId, format) {
      const result = await get(`/api/v1/traces/${traceId}/context?format=${format}`);
      if (!result.ok) return result;
      const path = result.value.headers.get("x-devlens-trace-path");
      return {
        ok: true,
        value: {
          text: result.value.text,
          url: path && TRACE_PATH.test(path) ? `${baseUrl}${path}` : undefined,
        },
      };
    },
  };
}
