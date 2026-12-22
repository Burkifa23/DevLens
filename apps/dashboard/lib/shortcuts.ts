/** The trace explorer's keyboard shortcuts, as pure functions. */

/** What a shortcut does: step the walk-through, switch it on or off, copy for the AI, show help. */
export type ShortcutAction = "next" | "prev" | "walk" | "copy" | "help";

const KEYS: Record<string, ShortcutAction> = {
  j: "next",
  k: "prev",
  w: "walk",
  c: "copy",
  "?": "help",
};

/** The shortcuts as shown in the explorer's help, in display order. */
export const SHORTCUTS: ReadonlyArray<{ key: string; does: string }> = [
  { key: "J / K", does: "Next / previous walk-through step" },
  { key: "W", does: "Walk through on or off" },
  { key: "C", does: "Copy for your AI agent" },
  { key: "?", does: "Show or hide this guide" },
];

/**
 * Which shortcut a key press means, or null. Never while typing (`editable`) or with a modifier
 * held, so the browser's own shortcuts keep working.
 */
export function shortcutAction(e: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  editable: boolean;
}): ShortcutAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey || e.editable) return null;
  return KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? null;
}

/**
 * Whether a single-key shortcut should act, given where focus is (WCAG 2.1.4).
 * - `pageWide`: the explorer is the page's main content, so keys also work with nothing focused.
 * - `enabled`: the "Single-key shortcuts" switch.
 */
export function shortcutInScope(o: {
  focus: "inside" | "page" | "elsewhere";
  pageWide: boolean;
  enabled: boolean;
}): boolean {
  if (!o.enabled) return false;
  return o.focus === "inside" || (o.pageWide && o.focus === "page");
}

/**
 * Tick marks for the timeline: multiples of 1, 2 or 5 × 10ⁿ ms, at most six. For example, 121 ms
 * gives 0, 50, 100.
 */
export function timeTicks(totalMs: number): number[] {
  if (totalMs <= 0) return [0];
  let step = 1;
  for (let magnitude = 1; ; magnitude *= 10) {
    const fit = [1, 2, 5].map((m) => m * magnitude).find((s) => totalMs / s <= 5);
    if (fit !== undefined) {
      step = fit;
      break;
    }
  }
  const ticks: number[] = [];
  for (let t = 0; t <= totalMs; t += step) ticks.push(t);
  return ticks;
}
