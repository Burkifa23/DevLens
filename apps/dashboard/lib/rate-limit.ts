/**
 * Per-project ingest limit: {@link SPANS_PER_MINUTE} spans in each 60-second window.
 *
 * In memory, so it holds for one instance only. Move it to Postgres or Redis before scaling out.
 */
export const SPANS_PER_MINUTE = 600;
const WINDOW_MS = 60_000;

const windows = new Map<string, { windowStart: number; count: number }>();
let lastSweep = 0;

/**
 * Whether `count` more spans fit in the current window. Duplicates count, because the limit is on
 * work, not stored rows. A rejected batch doesn't count, so a client that backs off can resume.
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
 * Agent read limit. Counted apart from ingest, so an agent stuck in a loop can't use up the
 * project's span budget.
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
