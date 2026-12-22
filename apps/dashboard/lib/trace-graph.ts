/**
 * Turns a flat list of spans into the failing path, the graph and the timeline. Pure functions,
 * safe to import in client components.
 *
 * Parent links are untrusted, so every traversal handles missing parents (drawn as orphans) and
 * cycles (cut).
 */
import type { Edge, Node } from "@xyflow/react";
import type { SpanKind, StoredSpan } from "@devlenshq/shared";

/** Width and height of one span node in the graph, in pixels. */
export const NODE_WIDTH = 264;
export const NODE_HEIGHT = 88;
/** Horizontal space between two columns of the lane layout, in pixels. */
export const COLUMN_GAP = 40;
/** Height of one lane (Browser, Server or Database), in pixels; nodes sit centred in it. */
export const LANE_HEIGHT = 136;

/**
 * The three horizontal lanes of the graph, top to bottom. A lane groups spans by where they
 * ran, so a trace reads like the request's journey: browser → server → database.
 */
export type Lane = "browser" | "server" | "database";
export const LANES: readonly Lane[] = ["browser", "server", "database"];

/** The lane a span kind is drawn in: `http` and `function` spans both ran on the server. */
export function laneOf(kind: SpanKind): Lane {
  if (kind === "browser") return "browser";
  if (kind === "database") return "database";
  return "server";
}

/** Traces with more spans than this start with their successful subtrees collapsed. */
const COLLAPSE_THRESHOLD = 50;
/** The narrowest waterfall bar, as a percentage, so 0 ms spans stay visible and clickable. */
const MIN_BAR_PCT = 0.5;

/**
 * Data carried by each graph node.
 * - `orphan`: its parent is missing or part of a cycle, so it is drawn as a root.
 * - `hiddenChildren`: how many descendants are collapsed under it.
 * - `offsetPct` / `widthPct`: when it ran, as percentages of the whole trace.
 */
export type SpanNodeData = {
  span: StoredSpan;
  orphan: boolean;
  onFailurePath: boolean;
  hiddenChildren: number;
  lane: Lane;
  column: number;
  /** Position in reading (tree) order: Left/Right arrow keys move to the previous/next step. */
  order: number;
  offsetPct: number;
  widthPct: number;
};

/**
 * One row of the Timeline (waterfall) tab. `offsetPct` and `widthPct` position the bar as a
 * percentage of the whole trace duration, so the view needs no pixel maths.
 */
export type WaterfallRow = {
  span: StoredSpan;
  depth: number;
  offsetPct: number;
  widthPct: number;
};

/** Start time in epoch milliseconds. */
const startOf = (span: StoredSpan) => Date.parse(span.startTime);
const byStart = (a: StoredSpan, b: StoredSpan) => startOf(a) - startOf(b);

/**
 * How deep each span sits in the tree: 0 for a root. A missing parent or a cycle makes a root.
 *
 * Iterative and memoized, so long or malformed chains stay O(n) and can't overflow the stack.
 */
export function spanDepths(spans: StoredSpan[]): Map<string, number> {
  const byId = new Map(spans.map((s) => [s.id, s]));
  const depths = new Map<string, number>();

  for (const start of spans) {
    if (depths.has(start.id)) continue;
    // Walk up until we reach a span whose depth is known, a missing parent, or a loop.
    const chain: StoredSpan[] = [];
    const onChain = new Set<string>();
    let current: StoredSpan | undefined = start;
    let base = -1; // depth of the span above the top of the chain (-1: the top is a root)
    while (current && !depths.has(current.id) && !onChain.has(current.id)) {
      chain.push(current);
      onChain.add(current.id);
      current = current.parentSpanId === undefined ? undefined : byId.get(current.parentSpanId);
    }
    if (current && depths.has(current.id)) base = depths.get(current.id)!;
    // Otherwise the walk hit a root or a loop: the last span on the chain becomes the root.
    // Number the chain from its top down: the top span gets base + 1, the next base + 2, and so on.
    for (let i = chain.length - 1; i >= 0; i--) depths.set(chain[i].id, base + (chain.length - i));
  }
  return depths;
}

/** The tree that the graph and the waterfall both walk, derived once from `spanDepths`. */
type TraceTree = {
  depths: Map<string, number>;
  roots: StoredSpan[];
  children: Map<string, StoredSpan[]>;
};

function buildTree(spans: StoredSpan[]): TraceTree {
  const depths = spanDepths(spans);
  const roots: StoredSpan[] = [];
  const children = new Map<string, StoredSpan[]>();
  for (const span of spans) {
    // Depth 0 means "draw as a root", even if parentSpanId points somewhere unusable.
    if (depths.get(span.id) === 0 || span.parentSpanId === undefined) roots.push(span);
    else children.set(span.parentSpanId, [...(children.get(span.parentSpanId) ?? []), span]);
  }
  roots.sort(byStart);
  for (const list of children.values()) list.sort(byStart);
  return { depths, roots, children };
}

/**
 * Pre-order (parent before children, children by start time) walk; stops descending at `stopAt`.
 */
function walk(tree: TraceTree, visit: (span: StoredSpan) => void, stopAt?: Set<string>): void {
  // An explicit stack instead of recursion: a very deep trace can't overflow the call stack.
  // Pushed in reverse, so pop() takes the earliest root (and below, the earliest child) first.
  const stack = [...tree.roots].reverse();
  const seen = new Set<string>(); // defensive: duplicate ids must not be visited twice
  while (stack.length > 0) {
    const span = stack.pop()!;
    if (seen.has(span.id)) continue;
    seen.add(span.id);
    visit(span);
    if (stopAt?.has(span.id)) continue;
    const kids = tree.children.get(span.id) ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}

/** Spans sorted deepest first, so a single pass can fold child results into parents. */
function deepestFirst(spans: StoredSpan[], depths: Map<string, number>): StoredSpan[] {
  return [...spans].sort((a, b) => depths.get(b.id)! - depths.get(a.id)!);
}

/**
 * The span a trace is named after: the earliest one without a parent, else the earliest.
 *
 * Not simply the earliest: a browser action and its first fetch often start in the same
 * millisecond. `listTraces` applies the same rule in SQL.
 */
export function traceRoot(spans: StoredSpan[]): StoredSpan {
  const parentless = spans.filter((s) => s.parentSpanId === undefined);
  const candidates = parentless.length > 0 ? parentless : spans;
  return candidates.reduce((best, s) => {
    const diff = Date.parse(s.startTime) - Date.parse(best.startTime);
    return diff < 0 || (diff === 0 && s.id < best.id) ? s : best;
  });
}

/**
 * The chain from the root to the deepest failed span, or `[]` when nothing failed.
 *
 * Errors bubble up, so the deepest one is closest to where the problem started. It is a place to
 * start looking, not proof.
 */
export function failurePath(spans: StoredSpan[]): StoredSpan[] {
  const depths = spanDepths(spans);
  let target: StoredSpan | undefined;
  for (const span of spans) {
    if (span.status !== "error") continue;
    const deeper = target === undefined || depths.get(span.id)! > depths.get(target.id)!;
    const tieButEarlier =
      target !== undefined &&
      depths.get(span.id) === depths.get(target.id) &&
      startOf(span) < startOf(target);
    if (deeper || tieButEarlier) target = span;
  }
  if (!target) return [];

  // Walk up from the failure through each parent to the root, then reverse into reading order.
  const byId = new Map(spans.map((s) => [s.id, s]));
  const path: StoredSpan[] = [];
  const visited = new Set<string>();
  let current: StoredSpan | undefined = target;
  while (current && !visited.has(current.id)) {
    path.push(current);
    visited.add(current.id);
    // Stop at a root (depth 0): its parentSpanId, if any, is missing or part of a cut loop.
    if (depths.get(current.id) === 0 || current.parentSpanId === undefined) break;
    current = byId.get(current.parentSpanId);
  }
  return path.reverse();
}

/**
 * Which spans start collapsed in a trace of more than 50: every parent with no error beneath it, so
 * the failing branch stays visible.
 */
export function defaultCollapsed(spans: StoredSpan[]): Set<string> {
  const collapsed = new Set<string>();
  if (spans.length <= COLLAPSE_THRESHOLD) return collapsed;

  const tree = buildTree(spans);
  const errorInSubtree = new Set<string>();
  // Deepest first: by the time we reach a span, all of its children have reported in.
  for (const span of deepestFirst(spans, tree.depths)) {
    if (span.status === "error") errorInSubtree.add(span.id);
    if (errorInSubtree.has(span.id) && tree.depths.get(span.id)! > 0)
      errorInSubtree.add(span.parentSpanId!);
  }
  for (const span of spans) {
    if (tree.children.has(span.id) && !errorInSubtree.has(span.id)) collapsed.add(span.id);
  }
  return collapsed;
}

/**
 * Each span's bar, as percentages of the trace. Shared by the graph and the timeline so they agree.
 */
function timing(
  spans: StoredSpan[],
): (span: StoredSpan) => { offsetPct: number; widthPct: number } {
  const traceStart = Math.min(...spans.map(startOf));
  const traceEnd = Math.max(...spans.map((s) => startOf(s) + s.durationMs));
  const total = traceEnd - traceStart || 1; // a 0 ms trace would otherwise divide by zero
  return (span) => ({
    offsetPct: ((startOf(span) - traceStart) / total) * 100,
    widthPct: Math.max(MIN_BAR_PCT, (span.durationMs / total) * 100),
  });
}

/**
 * Lays spans out as React Flow nodes and edges, in Browser, Server and Database rows.
 * - A child in its parent's lane goes one column right. In another lane it goes in the same column
 *   when there is room, which keeps a typical failing path 3 columns wide instead of 5.
 * - Each span has its own column within a lane, so nodes never overlap.
 * - `focusFailure` keeps only the failing path; a trace with no error is shown in full.
 */
export function toFlow(
  spans: StoredSpan[],
  opts: { collapsed: Set<string>; focusFailure: boolean },
): { nodes: Node<SpanNodeData>[]; edges: Edge[] } {
  const tree = buildTree(spans);
  const onPath = new Set(failurePath(spans).map((s) => s.id));

  // Count every span's descendants (deepest first, folding each subtree size into its parent).
  const subtreeSize = new Map<string, number>();
  for (const span of deepestFirst(spans, tree.depths)) {
    const size = (subtreeSize.get(span.id) ?? 0) + 1;
    subtreeSize.set(span.id, size);
    if (tree.depths.get(span.id)! > 0)
      subtreeSize.set(span.parentSpanId!, (subtreeSize.get(span.parentSpanId!) ?? 0) + size);
  }

  let visible: StoredSpan[] = [];
  walk(tree, (span) => visible.push(span), opts.collapsed);
  if (opts.focusFailure && onPath.size > 0) visible = visible.filter((s) => onPath.has(s.id));
  const visibleIds = new Set(visible.map((s) => s.id));

  const edges: Edge[] = [];
  for (const span of visible) {
    if (tree.depths.get(span.id)! > 0 && visibleIds.has(span.parentSpanId!)) {
      edges.push({
        id: `${span.parentSpanId}-${span.id}`,
        source: span.parentSpanId!,
        target: span.id,
      });
    }
  }

  // Columns: see the doc comment. `nextFree` is the first unused column of each lane.
  const byId = new Map(spans.map((s) => [s.id, s]));
  const nextFree = new Map<Lane, number>();
  const columnOf = new Map<string, number>();
  for (const span of visible) {
    const lane = laneOf(span.kind);
    const parent =
      tree.depths.get(span.id)! > 0 && visibleIds.has(span.parentSpanId!)
        ? byId.get(span.parentSpanId!)!
        : undefined;
    const wanted =
      parent === undefined ? 0 : columnOf.get(parent.id)! + (laneOf(parent.kind) === lane ? 1 : 0);
    const column = Math.max(wanted, nextFree.get(lane) ?? 0);
    columnOf.set(span.id, column);
    nextFree.set(lane, column + 1);
  }
  for (const edge of edges) {
    const [source, target] = [byId.get(edge.source)!, byId.get(edge.target)!];
    const down = LANES.indexOf(laneOf(target.kind)) - LANES.indexOf(laneOf(source.kind));
    const vertical = down !== 0 && columnOf.get(source.id) === columnOf.get(target.id);
    edge.sourceHandle = vertical ? (down > 0 ? "bottom" : "top") : "right";
    edge.targetHandle = vertical ? (down > 0 ? "top" : "bottom") : "left";
  }

  const barOf = timing(spans);
  const nodes = visible.map((span, order): Node<SpanNodeData> => {
    const collapsed = opts.collapsed.has(span.id);
    const lane = laneOf(span.kind);
    const column = columnOf.get(span.id)!;
    return {
      id: span.id,
      type: "span",
      position: {
        x: column * (NODE_WIDTH + COLUMN_GAP),
        y: LANES.indexOf(lane) * LANE_HEIGHT + (LANE_HEIGHT - NODE_HEIGHT) / 2,
      },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      data: {
        span,
        orphan: span.parentSpanId !== undefined && tree.depths.get(span.id) === 0,
        onFailurePath: onPath.has(span.id),
        hiddenChildren: collapsed ? subtreeSize.get(span.id)! - 1 : 0,
        lane,
        column,
        order,
        ...barOf(span),
      },
    };
  });
  return { nodes, edges };
}

/**
 * Which node an arrow key moves to, or `null`. Left and Right follow reading order; Up and Down go
 * to the nearest column in the next lane that has any node.
 */
export function neighbour(
  nodes: Node<SpanNodeData>[],
  fromId: string,
  key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
): string | null {
  const from = nodes.find((n) => n.id === fromId);
  if (!from) return null;
  const { column, lane, order } = from.data;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const target = order + (key === "ArrowRight" ? 1 : -1);
    return nodes.find((n) => n.data.order === target)?.id ?? null;
  }
  const step = key === "ArrowDown" ? 1 : -1;
  for (let l = LANES.indexOf(lane) + step; l >= 0 && l < LANES.length; l += step) {
    const inLane = nodes.filter((n) => n.data.lane === LANES[l]);
    if (inLane.length === 0) continue;
    const distance = (n: Node<SpanNodeData>) => Math.abs(n.data.column - column);
    return inLane.reduce((best, n) =>
      distance(n) < distance(best) ||
      (distance(n) === distance(best) && n.data.column < best.data.column)
        ? n
        : best,
    ).id;
  }
  return null;
}

/**
 * Rows for the Timeline tab, depth-first. Bars are at least 0.5% wide so 0 ms spans stay visible.
 * Browser and server clocks can disagree, so bar order isn't guaranteed.
 */
export function toWaterfall(spans: StoredSpan[]): WaterfallRow[] {
  if (spans.length === 0) return [];
  const tree = buildTree(spans);
  const barOf = timing(spans);

  const rows: WaterfallRow[] = [];
  walk(tree, (span) => rows.push({ span, depth: tree.depths.get(span.id)!, ...barOf(span) }));
  return rows;
}
