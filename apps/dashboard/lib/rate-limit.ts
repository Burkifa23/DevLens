/**
 * Per-project ingest rate limit: at most {@link SPANS_PER_MINUTE} spans per
 * project in each fixed 60-second window.
 *
 * 600/minute is a conservative demo default, not a measured production capacity.
 *
 * Deliberate shortcut: in-memory, single instance only; move to Postgres/Redis if horizontally
 * scaled. (Two server instances would each allow 600, and a restart resets the counts.)
 */
export const SPANS_PER_MINUTE = 600;
const WINDOW_MS = 60_000;

const windows = new Map<string, { windowStart: number; count: number }>();
let lastSweep = 0;

/**
 * Records an attempt to ingest `count` spans for `projectId` and says whether
 * it fits in the current window. Duplicates count too: the limit is on work
 * the server is asked to do, not on rows that end up stored.
 *
 * A rejected batch is not added to the count, so a client that backs off
 * (the SDKs pause 60 s after a 429) can resume in the same window.
 *
 * `now` is a parameter so tests can move the clock.
 */
export function allowSpans(projectId: string, count: number, now: number = Date.now()): boolean {
  sweepIdle(now);
  let entry = windows.get(projectId);
  // A fixed window: the first request after 60 s starts a fresh window with a count of zero.
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    windows.set(projectId, entry);
  }
  // The whole batch must fit; a refused batch isn't counted (see above).
  if (entry.count + count > SPANS_PER_MINUTE) return false;
  entry.count += count;
  return true;
}

/**
 * Agent read API limit (Task 12): at most {@link AGENT_REQUESTS_PER_MINUTE} requests per project
 * per fixed 60-second window, counted in a separate map so an agent stuck in a loop can never use
 * up the project's span-ingest budget (or the other way round). Same single-instance caveat as
 * above.
 */
export const AGENT_REQUESTS_PER_MINUTE = 60;
const agentWindows = new Map<string, { windowStart: number; count: number }>();

/**
 * Records one agent API request for `projectId`. When the window is full, says how many whole
 * seconds remain until it resets, for the `Retry-After` header.
 */
export function allowAgentRequest(
  projectId: string,
  now: number = Date.now(),
): { ok: true } | { ok: false; retryAfterSeconds: number } {
  sweepIdle(now);
  let entry = agentWindows.get(projectId);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    agentWindows.set(projectId, entry);
  }
  if (entry.count >= AGENT_REQUESTS_PER_MINUTE) {
    return {
      ok: false,
      retryAfterSeconds: Math.ceil((entry.windowStart + WINDOW_MS - now) / 1000),
    };
  }
  entry.count += 1;
  return { ok: true };
}

/**
 * At most once per window, forgets projects whose window has ended, so the maps can't grow without
 * bound.
 */
function sweepIdle(now: number): void {
  if (now - lastSweep < WINDOW_MS) return;
  lastSweep = now;
  for (const map of [windows, agentWindows]) {
    for (const [projectId, entry] of map) {
      if (now - entry.windowStart >= WINDOW_MS) map.delete(projectId);
    }
  }
}

/**
 * How many windows the limiter is currently tracking, ingest and agent maps together (for tests).
 */
export function trackedProjects(): number {
  return windows.size + agentWindows.size;
}
