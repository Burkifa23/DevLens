"use client";

import type { Propagation } from "@/lib/live";
import { useViewport, type Edge, type Node, type NodeProps } from "@xyflow/react";
import type { StoredSpan } from "@devlenshq/shared";
import { edgeLabel } from "@/lib/span-labels";
import { COLUMN_GAP, LANE_HEIGHT, LANES, laneOf, NODE_WIDTH, type Lane } from "@/lib/trace-graph";

/** Display names for the three lanes, top to bottom. */
export const LANE_LABEL: Record<Lane, string> = {
  browser: "Browser",
  server: "Server",
  database: "Database",
};

/**
 * The React Flow node type for a lane background (registered as `nodeTypes={{ lane: LaneBand }}`).
 */
export type LaneFlowNode = Node<{ lane: Lane }, "lane">;

/**
 * One lane's background and label. It is a React Flow node so that it pans and zooms with the
 * graph, but it isn't interactive. The label sticks to the canvas's left edge while panning.
 */
export function LaneBand({ data, positionAbsoluteX }: NodeProps<LaneFlowNode>) {
  const { x, zoom } = useViewport();
  // The canvas's left edge in graph coordinates, relative to this band; 12 screen px of margin.
  const left = Math.max(12, -x / zoom - positionAbsoluteX + 12 / zoom);
  return (
    <div className="size-full border-b border-dashed border-border bg-muted/30">
      <span
        className="absolute top-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        style={{ left }}
      >
        {LANE_LABEL[data.lane]}
      </span>
    </div>
  );
}

/** How far lane bands reach past the first and last column, in pixels. */
const LANE_PAD = 32;

/** One background band per lane, wide enough for `columns` columns. */
export function laneBands(columns: number): LaneFlowNode[] {
  const width = Math.max(1, columns) * (NODE_WIDTH + COLUMN_GAP) - COLUMN_GAP + 2 * LANE_PAD;
  return LANES.map((lane, i) => ({
    id: `lane-${lane}`,
    type: "lane",
    position: { x: -LANE_PAD, y: i * LANE_HEIGHT },
    width,
    height: LANE_HEIGHT,
    data: { lane },
    zIndex: -1,
    selectable: false,
    focusable: false,
    style: { pointerEvents: "none" },
  }));
}

/**
 * Styles `toFlow`'s edges: the failing path is red, and only edges that cross lanes are labelled.
 * Those are the real hops (an HTTP request or a query); same-lane edges are in-process calls.
 *
 * During the first draw (`draw` set) each line appears just before the step it leads to.
 */
export function styleEdges(
  edges: Edge[],
  spanById: Map<string, StoredSpan>,
  onPath: Set<string>,
  draw: Propagation | null,
): Edge[] {
  return edges.map((e) => {
    const source = spanById.get(e.source)!;
    const target = spanById.get(e.target)!;
    const failing = onPath.has(e.source) && onPath.has(e.target);
    const lineAt = draw?.lineAt.get(e.target);
    const targetAt = draw?.appear.get(e.target);
    const failAt = draw?.fail.get(e.target);
    // The label arrives with the step it leads to.
    const fadeIn =
      draw && targetAt !== undefined
        ? `devlens-fade-in ${draw.fadeMs}ms ease-out ${targetAt}ms backwards`
        : undefined;
    const drawLine =
      draw && lineAt !== undefined
        ? `devlens-edge-draw ${draw.lineMs}ms ease-out ${lineAt}ms backwards`
        : undefined;
    const animation =
      drawLine &&
      (failing && failAt !== undefined
        ? `${drawLine}, devlens-fail-stroke 250ms ease-out ${failAt + draw!.backMs / 2}ms backwards`
        : drawLine);
    const label = (laneOf(source.kind) !== laneOf(target.kind) && edgeLabel(target)) || undefined;
    return {
      ...e,
      type: "smoothstep",
      style: {
        ...(failing && { stroke: "var(--status-error)", strokeWidth: 2 }),
        ...(animation && { animation }),
      },
      label,
      // Screen readers announce edges; without this they read out raw span ids.
      ariaLabel: `${source.name} to ${target.name}${label ? `: ${label}` : ""}${failing ? ", on the failing path" : ""}`,
      labelStyle: {
        fontFamily: "var(--font-mono, ui-monospace, monospace)",
        fontSize: 12,
        ...(fadeIn && { animation: fadeIn }),
      },
      labelBgStyle: fadeIn ? { animation: fadeIn } : undefined,
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
      animated: failing && !draw,
    };
  });
}
