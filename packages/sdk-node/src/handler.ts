import { parseTraceparent, type Span } from "@devlenshq/shared";
import {
  contextOf,
  endSpan,
  messageOf,
  safely,
  scheduleFlush,
  spanContext,
  startSpan,
  type ActiveSpan,
  type SpanContext,
} from "./context.ts";
import { sourceFromStack } from "./stack.ts";

/**
 * Wraps a route handler so each request becomes an `http` span, continuing the browser's trace when
 * the request has a valid `traceparent`.
 * - A returned 4xx stays `ok`, because the app answered on purpose. A returned 5xx or a throw is
 *   `error`.
 * - Records only the method, path and status: never bodies, headers or cookies.
 * - Delivery starts after the response and is never awaited.
 *
 * @example export const POST = withDevLens("POST /api/register", async (req) => { … });
 */
export function withDevLens<C>(
  name: string,
  handler: (req: Request, ctx: C) => Promise<Response>,
): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    let active: ActiveSpan | undefined;
    let attributes: Span["attributes"] = {};
    try {
      // The browser's fetch span becomes this request's parent, joining both halves of the trace.
      const incoming = parseTraceparent(req.headers.get("traceparent"));
      const parent: SpanContext | undefined = incoming
        ? { traceId: incoming.traceId, spanId: incoming.parentSpanId }
        : undefined;
      attributes = { method: req.method, path: new URL(req.url).pathname };
      active = startSpan(name, "http", parent);
    } catch {
      active = undefined; // capture failed: run the app untraced rather than break it
    }
    if (!active) return handler(req, ctx);
    // A const copy, so TypeScript keeps it narrowed (not undefined) inside the callbacks below.
    const running = active;

    let res: Response;
    try {
      // Inside run(), span() and Prisma calls find this span through AsyncLocalStorage and become
      // its children, even across awaits and with other requests running at the same time.
      res = await spanContext.run(contextOf(running), () => handler(req, ctx));
    } catch (err) {
      // safely(): a failure inside DevLens must never replace the app's own error.
      safely(() =>
        endSpan(running, {
          status: "error",
          errorMessage: messageOf(err),
          source: err instanceof Error ? sourceFromStack(err.stack) : undefined,
          attributes,
        }),
      );
      safely(scheduleFlush);
      throw err; // unchanged: tracing never alters what the app does
    }
    safely(() =>
      endSpan(running, {
        // A 4xx is a deliberate answer (a 409 for a duplicate email), not a server failure.
        status: res.status >= 500 ? "error" : "ok",
        attributes: { ...attributes, httpStatus: res.status },
      }),
    );
    // Starts sending in the background, not awaited, so delivery never delays the response.
    safely(scheduleFlush);
    return res;
  };
}
