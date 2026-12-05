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
 * The two paces of the first draw: the landing page tells the story; the dashboard gets to the
 * point.
 */
const PACES = {
  hero: { stepMs: 200, budgetMs: 1000 },
  dashboard: { stepMs: 100, budgetMs: 500 },
} as const;

/**
 * When each part of the graph appears during the first draw, in ms from the start (`propagation`).
 */
export type Propagation = {
  /** When each span's card starts to appear. */
  appear: Map<string, number>;
  /** When the line into each span (from its caller) starts to draw. */
  lineAt: Map<string, number>;
  /** How long a line takes to draw, and a card to fade in. */
  lineMs: number;
  fadeMs: number;
  /**
   * When each span on the failing path turns red: the root cause first, then back up to the click.
   */
  fail: Map<string, number>;
  /** The gap between two steps turning red (a failing line turns red halfway through it). */
  backMs: number;
  /** When the whole draw is over. */
  totalMs: number;
};

/**
 * The graph's first draw, told as what happened: the request goes down (each step appears after
 * the one that called it, its line drawing in just before it), then the failure comes back up
 * (the root cause turns red, then each step on the failing path, back to the click). That is how
 * errors bubble, so the animation explains "root cause" before anyone reads a word.
 *
 * `depths` gives each span's depth in the call tree; `path` is the failing path from the click
 * to the root cause (empty for a successful trace, which only draws forward). The landing page
 * uses the "hero" pace (1.6 s for the demo); the dashboard "dashboard" (0.8 s). A deep trace
 * shortens its steps to fit the same time.
 */
export function propagation(
  depths: Map<string, number>,
  path: string[],
  pace: keyof typeof PACES,
): Propagation {
  const { stepMs, budgetMs } = PACES[pace];
  const maxDepth = Math.max(0, ...depths.values());
  const step = Math.min(stepMs, budgetMs / (maxDepth + 1));
  const back = step / 2;
  const lineMs = Math.round(step * 0.6);
  const appear = new Map<string, number>();
  const lineAt = new Map<string, number>();
  for (const [id, depth] of depths) {
    appear.set(id, Math.round(depth * step));
    if (depth > 0) lineAt.set(id, Math.round(depth * step - step * 0.7));
  }
  const fail = new Map<string, number>();
  const root = path.at(-1);
  let end = maxDepth * step;
  if (root !== undefined) {
    const turn = (appear.get(root) ?? 0) + step; // once the request has reached the root cause
    path.forEach((id, i) => fail.set(id, Math.round(turn + (path.length - 1 - i) * back)));
    end = turn + (path.length - 1) * back;
  }
  return {
    appear,
    lineAt,
    lineMs,
    fadeMs: Math.round(Math.min(200, step)),
    fail,
    backMs: Math.round(back),
    totalMs: Math.round(end + step),
  };
}
