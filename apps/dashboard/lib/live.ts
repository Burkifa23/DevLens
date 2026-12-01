/**
 * Pure rules behind the live trace list and the graph draw-in (Task 14). Kept free of React so
 * they can be unit-tested; the components in components/live-refresh.tsx, trace-table.tsx and
 * span-node.tsx apply them.
 */

/** How often the trace list refreshes while live. Polling, not push: see README "Live updates". */
export const LIVE_INTERVAL_MS = 3000;

/**
 * Refresh only when someone can see the result: the tab is visible, it's the first page (an
 * "Older" page never gains new rows) and the user hasn't paused it. A hidden tab makes no
 * requests, so Neon can scale to zero when nobody's watching.
 */
export function shouldPoll(s: { visible: boolean; firstPage: boolean; paused: boolean }): boolean {
  return s.visible && s.firstPage && !s.paused;
}

/**
 * The trace ids to highlight: those in `current` that weren't in `previous`.
 * `previous === null` means the first render, which highlights nothing, otherwise every row
 * would flash when the page opens.
 */
export function newTraceIds(previous: string[] | null, current: string[]): Set<string> {
  if (previous === null) return new Set();
  const seen = new Set(previous);
  return new Set(current.filter((id) => !seen.has(id)));
}

/**
 * When a node at `depth` starts appearing in the graph draw-in: 80 ms per level, capped at 800 ms.
 * With a 200 ms animation, even a deep trace is fully drawn within 1 s.
 */
export function drawDelayMs(depth: number): number {
  return Math.min(depth * 80, 800);
}
