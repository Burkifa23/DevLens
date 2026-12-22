/**
 * Rules behind the live trace list and the graph's first draw, free of React so they can be tested.
 */

/** How often the trace list refreshes while live. */
export const LIVE_INTERVAL_MS = 3000;

/**
 * Refresh only when someone can see the result: the tab is visible, it is the first page and
 * updates aren't paused.
 */
export function shouldPoll(s: { visible: boolean; firstPage: boolean; paused: boolean }): boolean {
  return s.visible && s.firstPage && !s.paused;
}

/**
 * The trace ids to highlight as new. `previous === null` is the first render, which highlights
 * nothing.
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
 * Timings for the graph's first draw: the request goes down step by step, then the failure turns
 * red from the root cause back up to the click, the way errors bubble.
 *
 * `path` is the failing path, or empty for a successful trace. Deep traces shorten each step to fit
 * the same total time.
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
