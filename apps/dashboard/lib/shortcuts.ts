/**
 * The trace explorer's keyboard shortcuts, as pure functions so they can be tested without a
 * browser. Single letters, like Gmail or GitHub, because the explorer is used a lot by people
 * who keep their hands on the keyboard.
 */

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
 * Which shortcut a key press means, or null. Never fires while you type in a field
 * (`editable`) or with Cmd, Ctrl or Alt held, so it can't steal the browser's own shortcuts
 * (Cmd+C stays copy, Ctrl+W stays close tab). Case-insensitive, so Caps Lock doesn't break it.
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
 * Whether a single-key shortcut should act, given where keyboard focus is (WCAG 2.2 SC 2.1.4:
 * single-character shortcuts must be switchable off or limited to when their component has focus).
 *
 * - `focus`: `"inside"` the explorer, on the `"page"` itself (nothing focused), or `"elsewhere"`
 *   (another button, link or control, which keeps its own keys).
 * - `pageWide`: the explorer is the page's main content (`/demo`, a trace), so keys work with
 *   nothing focused. On the landing page it isn't, so keys only work inside it.
 * - `enabled`: the "Single-key shortcuts" switch in the explorer's guide.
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
 * Round tick marks for the timeline's time axis: 0 and every multiple of a 1, 2 or 5 × 10ⁿ
 * millisecond step up to `totalMs`, choosing the smallest step that gives at most six ticks.
 * For example 121 ms → 0, 50, 100. A zero-length trace gets just 0.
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
