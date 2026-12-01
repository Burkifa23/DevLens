"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AlertCircle, Braces, Database, Globe, Server } from "lucide-react";
import { createContext, useContext } from "react";
import type { SpanKind } from "@devlenshq/shared";
import { statusChip } from "@/lib/span-labels";
import type { SpanNodeData } from "@/lib/trace-graph";
import { cn } from "cn";

/** The React Flow node type this component renders (registered as `nodeTypes={{ span: SpanNode }}`). */
export type SpanFlowNode = Node<SpanNodeData, "span">;

/** The keys that move focus between nodes (see `neighbour` in lib/trace-graph.ts). */
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const ARROW_KEYS = new Set<string>(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/**
 * What every span node needs from the explorer, passed through React context instead of node
 * data so the node data keeps the exact `SpanNodeData` shape `toFlow` produces.
 * - `failureSpanId`: the end of the failure path (the root cause). Only that node gets
 *   `data-testid="span-node-error"`, so the end-to-end tests find exactly one failure node.
 * - `select(id, additive)`: click selects one span; shift-click adds or removes it.
 * - `toggleCollapse(id)`: double-click collapses or expands the span's children.
 * - `move(fromId, key)`: an arrow key was pressed on a node; the explorer moves focus.
 * - `drawDelays`: during the first draw only, when each node starts appearing, in ms;
 *   null afterwards, so collapsing or expanding later never replays the animation.
 * - `walk`: in Walk-through mode, the step number of each span on the failing path and the
 *   current step's span; null in Explore mode.
 */
export const SpanNodeActions = createContext<{
  failureSpanId: string | undefined;
  select: (id: string, additive: boolean) => void;
  toggleCollapse: (id: string) => void;
  move: (fromId: string, key: ArrowKey) => void;
  drawDelays: Map<string, number> | null;
  walk: { currentId: string | null; stepOf: Map<string, number> } | null;
}>({ failureSpanId: undefined, select: () => {}, toggleCollapse: () => {}, move: () => {}, drawDelays: null, walk: null });

/**
 * One icon and accent color per span kind. Full class names are written out so Tailwind can
 * find them. The icon carries the meaning too, so color is never the only signal.
 */
export const KIND_STYLE: Record<SpanKind, { icon: typeof Globe; label: string; text: string; tile: string; bar: string }> = {
  browser: { icon: Globe, label: "Browser", text: "text-kind-browser", tile: "bg-kind-browser/12 text-kind-browser", bar: "bg-kind-browser" },
  http: { icon: Server, label: "HTTP", text: "text-kind-http", tile: "bg-kind-http/12 text-kind-http", bar: "bg-kind-http" },
  function: { icon: Braces, label: "Function", text: "text-kind-function", tile: "bg-kind-function/12 text-kind-function", bar: "bg-kind-function" },
  database: { icon: Database, label: "Database", text: "text-kind-database", tile: "bg-kind-database/12 text-kind-database", bar: "bg-kind-database" },
};

/** Formats a duration for display: whole milliseconds under a second, else seconds. */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Moves keyboard focus to the node button of span `id`, if it is on the page. `preventScroll`,
 * because the browser's scroll-into-view would scroll React Flow's clipped container and shift
 * the drawing; the explorer pans the graph itself instead.
 */
export function focusSpanNode(id: string): void {
  document.querySelector<HTMLElement>(`[data-span-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

/**
 * A span in the trace graph, as a card:
 * - top row: kind icon, name, and a status chip (`statusChip`: HTTP status, Prisma code or "error");
 * - a `file:line` chip, only when the span recorded a source location;
 * - a timing bar showing when the span ran within the whole trace.
 *
 * Other signals: red border when the span failed; dashed border when it is an orphan (its
 * parent never arrived); a "+N" badge when N descendants are collapsed; a ring when selected;
 * a slow pulse on the root cause once the graph has drawn (a still ring under reduced motion).
 * In Walk-through mode, spans on the failing path show their step number, the current step is
 * ringed, and everything else is dimmed.
 *
 * The whole node is a real `<button>`: Tab reaches it, Enter or Space selects it (Shift adds
 * to the selection), and the arrow keys move to the neighbouring node.
 */
export function SpanNode({ data, selected }: NodeProps<SpanFlowNode>) {
  const { span, orphan, onFailurePath, hiddenChildren, offsetPct, widthPct } = data;
  const { failureSpanId, select, toggleCollapse, move, drawDelays, walk } = useContext(SpanNodeActions);
  const kind = KIND_STYLE[span.kind];
  const Icon = kind.icon;
  const failed = span.status === "error";
  const chip = statusChip(span);
  const rootCause = span.id === failureSpanId;
  const step = walk?.stepOf.get(span.id);
  const current = walk !== null && walk.currentId === span.id;
  // First draw: fade in at this depth's delay; a failed node's red border arrives after it appears.
  const delay = drawDelays?.get(span.id);
  const drawStyle =
    delay === undefined
      ? undefined
      : {
          animation:
            `devlens-node-in 200ms ease-out ${delay}ms backwards` +
            (rootCause ? `, devlens-fail-border 400ms ease-out ${delay + 200}ms backwards` : ""),
        };
  const summary = `${kind.label} · ${formatDuration(span.durationMs)}${chip ? ` · ${chip}` : ""}`;

  return (
    <>
      {/* Handles are where edges attach: the graph reads left to right, so parents connect from
          the right side and children from the left. */}
      <Handle type="target" position={Position.Left} isConnectable={false} className="opacity-0!" />
      <button
        type="button"
        data-testid={rootCause ? "span-node-error" : "span-node"}
        data-span-id={span.id}
        aria-pressed={selected}
        title={`${span.name}\n${summary}`}
        onClick={(e) => select(span.id, e.shiftKey)}
        onDoubleClick={() => toggleCollapse(span.id)}
        onKeyDown={(e) => {
          if (!ARROW_KEYS.has(e.key)) return;
          e.preventDefault(); // keep the canvas from scrolling
          move(span.id, e.key as ArrowKey);
        }}
        style={drawStyle}
        className={cn(
          "nodrag relative grid h-[88px] w-60 content-center gap-1.5 rounded-xl border bg-card px-3 text-left text-card-foreground shadow-sm outline-none transition-opacity",
          "focus-visible:ring-3 focus-visible:ring-ring/50",
          // Only the root cause is framed in red. Spans the error merely passed through keep a
          // neutral frame (their red chip still says they failed), so red points at one place.
          rootCause
            ? "border-2 border-status-error shadow-[0_6px_16px_-6px_rgb(0_0_0/0.25)]"
            : onFailurePath
              ? "border-foreground/35"
              : "border-border",
          orphan && "border-dashed",
          selected && "ring-2 ring-primary",
          rootCause && drawDelays === null && "devlens-root-cause",
          walk !== null && step === undefined && "opacity-25",
          current && "ring-2 ring-foreground",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* The kind shows as a tinted icon tile (Browser blue, Server violet/teal, Database amber). */}
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-md", kind.tile)}>
            <Icon className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{span.name}</span>
          {chip && (
            <span
              className={cn(
                "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs leading-none",
                failed ? "bg-status-error/15 text-status-error" : "bg-muted text-muted-foreground",
              )}
            >
              {chip}
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0">{formatDuration(span.durationMs)}</span>
          {span.source && (
            <span className="min-w-0 truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs leading-none">
              {span.source.file.split("/").pop()}:{span.source.line}
            </span>
          )}
          {orphan && <span className="shrink-0">· parent missing</span>}
        </span>
        <span aria-hidden className="relative block h-1 overflow-hidden rounded-full bg-muted">
          <span
            className={cn("absolute inset-y-0 rounded-full", rootCause ? "bg-status-error" : kind.bar)}
            style={{ left: `${offsetPct}%`, width: `${widthPct}%` }}
          />
        </span>
        {step !== undefined && (
          <span
            aria-hidden
            className={cn(
              "absolute -right-2.5 -top-2.5 grid size-6 place-items-center rounded-full border text-[11px] font-bold",
              current ? "border-foreground bg-foreground text-background" : "bg-background text-muted-foreground",
            )}
          >
            {step}
          </span>
        )}
        {/* The button's accessible name is its visible text (so speech input can say "click
            DemoUser.create", WCAG 2.5.3) plus this, for what is shown only by colour or icon. */}
        <span className="sr-only">
          {` (${kind.label} span${failed ? ", failed" : ""}${rootCause ? ", root cause" : ""}${hiddenChildren > 0 ? `, ${hiddenChildren} hidden` : ""}${step ? `, step ${step}` : ""})`}
        </span>
        {rootCause && (
          <span
            aria-hidden
            className="absolute -top-2.5 left-3 rounded-full bg-status-error px-2 py-0.5 text-[11px] font-semibold leading-none text-white dark:text-background"
          >
            Root cause
          </span>
        )}
        {failed && !chip && <AlertCircle aria-hidden className="absolute right-2 top-2 size-4 text-status-error" />}
        {hiddenChildren > 0 && (
          <span aria-hidden className="absolute -bottom-2.5 right-2 rounded-full border bg-background px-1.5 text-xs font-medium">
            +{hiddenChildren}
          </span>
        )}
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0!" />
    </>
  );
}
