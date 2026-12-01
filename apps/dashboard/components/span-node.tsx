"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AlertCircle, Braces, Database, Globe, Server } from "lucide-react";
import { createContext, useContext } from "react";
import type { SpanKind } from "@devlens/shared";
import type { SpanNodeData } from "@/lib/trace-graph";
import { cn } from "cn";

/** The React Flow node type this component renders (registered as `nodeTypes={{ span: SpanNode }}`). */
export type SpanFlowNode = Node<SpanNodeData, "span">;

/**
 * What every span node needs from the explorer, passed through React context instead of node
 * data so the node data keeps the exact `SpanNodeData` shape Task 9 produces.
 * - `failureSpanId`: the end of the failure path. Only that node gets `data-testid="span-node-error"`,
 *   so the end-to-end test (Task 11) finds exactly one failure node.
 * - `select(id, additive)`: click selects one span; shift-click adds or removes it.
 * - `toggleCollapse(id)`: double-click collapses or expands the span's children.
 * - `drawDelays`: during the first draw only (Task 14), when each node starts appearing, in ms;
 *   null afterwards, so collapsing or expanding later never replays the animation.
 */
export const SpanNodeActions = createContext<{
  failureSpanId: string | undefined;
  select: (id: string, additive: boolean) => void;
  toggleCollapse: (id: string) => void;
  drawDelays: Map<string, number> | null;
}>({ failureSpanId: undefined, select: () => {}, toggleCollapse: () => {}, drawDelays: null });

/**
 * One icon and accent color per span kind. Full class names are written out so Tailwind can
 * find them. The icon carries the meaning too, so color is never the only signal.
 */
export const KIND_STYLE: Record<SpanKind, { icon: typeof Globe; label: string; text: string; border: string; bar: string }> = {
  browser: { icon: Globe, label: "Browser", text: "text-kind-browser", border: "border-l-kind-browser", bar: "bg-kind-browser" },
  http: { icon: Server, label: "HTTP", text: "text-kind-http", border: "border-l-kind-http", bar: "bg-kind-http" },
  function: { icon: Braces, label: "Function", text: "text-kind-function", border: "border-l-kind-function", bar: "bg-kind-function" },
  database: { icon: Database, label: "Database", text: "text-kind-database", border: "border-l-kind-database", bar: "bg-kind-database" },
};

/** Formats a duration for display: whole milliseconds under a second, else seconds. */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/**
 * A span in the trace graph: kind icon, name and duration.
 *
 * - Red border and an error icon (with "failed" for screen readers) when the span failed.
 * - Dashed border when it is an orphan, meaning its parent never arrived (or the parent link
 *   was unusable), so it is drawn as a root.
 * - A "+N" badge when N descendants are hidden by collapsing.
 * - A thicker ring when selected.
 *
 * The whole node is a real `<button>`, so it can be reached with Tab and activated with
 * Enter or Space (Shift+Enter adds to the selection), not just clicked with a mouse.
 */
export function SpanNode({ data, selected }: NodeProps<SpanFlowNode>) {
  const { span, orphan, onFailurePath, hiddenChildren } = data;
  const { failureSpanId, select, toggleCollapse, drawDelays } = useContext(SpanNodeActions);
  const kind = KIND_STYLE[span.kind];
  const Icon = kind.icon;
  const failed = span.status === "error";
  // First draw: fade in at this depth's delay; a failed node's red border arrives after it appears.
  const delay = drawDelays?.get(span.id);
  const drawStyle =
    delay === undefined
      ? undefined
      : {
          animation:
            `devlens-node-in 200ms ease-out ${delay}ms backwards` +
            (failed ? `, devlens-fail-border 400ms ease-out ${delay + 200}ms backwards` : ""),
        };

  return (
    <>
      {/* Handles are where edges attach: parents connect from the bottom, children from the top. */}
      <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0!" />
      <button
        type="button"
        data-testid={span.id === failureSpanId ? "span-node-error" : "span-node"}
        aria-pressed={selected}
        aria-label={`${kind.label} span ${span.name}, ${formatDuration(span.durationMs)}${failed ? ", failed" : ""}${orphan ? ", parent missing" : ""}${hiddenChildren > 0 ? `, ${hiddenChildren} hidden` : ""}`}
        title={span.name}
        onClick={(e) => select(span.id, e.shiftKey)}
        onDoubleClick={() => toggleCollapse(span.id)}
        style={drawStyle}
        className={cn(
          "nodrag relative flex h-16 w-60 items-center gap-2 rounded-lg border border-l-4 bg-card px-3 text-left text-card-foreground shadow-sm outline-none",
          "focus-visible:ring-3 focus-visible:ring-ring/50",
          kind.border,
          failed ? "border-status-error" : "border-border",
          orphan && "border-dashed",
          onFailurePath && !failed && "border-foreground/40",
          selected && "ring-2 ring-primary",
        )}
      >
        <Icon aria-hidden className={cn("size-4 shrink-0", kind.text)} />
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm font-medium">{span.name}</span>
          <span className="text-xs text-muted-foreground">
            {kind.label} · {formatDuration(span.durationMs)}
            {orphan && " · parent missing"}
          </span>
        </span>
        {failed && <AlertCircle aria-hidden className="size-4 shrink-0 text-status-error" />}
        {hiddenChildren > 0 && (
          <span aria-hidden className="absolute -bottom-2.5 right-2 rounded-full border bg-background px-1.5 text-xs font-medium">
            +{hiddenChildren}
          </span>
        )}
      </button>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0!" />
    </>
  );
}
