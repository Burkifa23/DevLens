"use client";

import type { Node, NodeProps } from "@xyflow/react";
import type { Lane } from "@/lib/trace-graph";

/** Display names for the three lanes, top to bottom. */
export const LANE_LABEL: Record<Lane, string> = { browser: "Browser", server: "Server", database: "Database" };

/** The React Flow node type for a lane background (registered as `nodeTypes={{ lane: LaneBand }}`). */
export type LaneFlowNode = Node<{ lane: Lane }, "lane">;

/**
 * One lane's background band with its label ("Browser", "Server", "Database"), drawn behind the
 * span nodes. It is a React Flow node so it pans and zooms with the graph, but it is not
 * interactive: no handles, not focusable, and pointer events pass through to the canvas.
 */
export function LaneBand({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div className="size-full border-b border-dashed border-border bg-muted/30">
      <span className="absolute left-3 top-1 text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
        {LANE_LABEL[data.lane]}
      </span>
    </div>
  );
}
