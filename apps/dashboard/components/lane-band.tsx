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
 * One lane's background band with its label ("Browser", "Server", "Database"), drawn behind the
 * span nodes. It is a React Flow node so it pans and zooms with the graph, but it is not
 * interactive: no handles, not focusable, and pointer events pass through to the canvas.
 *
 * The label sticks to the canvas's left edge: when the graph is panned (a long trace, or one
 * opened on its root cause), it slides along its band instead of scrolling out of view, so you
 * always know which lane you are looking at.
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

/**
 * One background band per lane (Browser, Server, Database), wide enough for `columns` columns.
 * Bands are React Flow nodes so they pan and zoom with the graph; they sit behind the spans
 * and let pointer events through. Shared by the explorer and the landing page preview.
 */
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
 * Turns `toFlow`'s plain edges into what the graph draws:
 * - smooth right-angled edges; the failing path (`onPath`) red;
 * - a label only on edges that cross lanes. Those are the real hops (browser → server is the
 *   HTTP request, server → database is the query); same-lane edges are in-process calls, and
 *   their label would repeat the next hop's in a gap too narrow to read;
 * - during the first draw (`draw` set, see `propagation`) each line draws itself from its caller
 *   to the next step just before that step appears, and a failing line turns red as the failure
 *   comes back up; afterwards the failing path's dashes flow towards the failure (React Flow's
 *   built-in `animated`; the global reduced-motion rule stops both).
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
