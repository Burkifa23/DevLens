"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { AlertCircle, Braces, Database, Globe, Server } from "lucide-react";
import { createContext, useContext } from "react";
import type { SpanKind } from "@devlenshq/shared";
import type { Propagation } from "@/lib/live";
import { statusChip } from "@/lib/span-labels";
import type { SpanNodeData } from "@/lib/trace-graph";
import { cn } from "cn";

/**
 * The React Flow node type this component renders (registered as `nodeTypes={{ span: SpanNode }}`).
 */
export type SpanFlowNode = Node<SpanNodeData, "span">;

/** The keys that move focus between nodes (see `neighbour` in lib/trace-graph.ts). */
export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
const ARROW_KEYS = new Set<string>(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/**
 * What every span node needs from the explorer. Passed through context so that node data stays
 * exactly what `toFlow` produces.
 * - `failureSpanId`: the root cause.
 * - `select(id, additive)`: inspect a span; `additive` (shift-click) picks it for the export.
 * - `move(fromId, key)`: an arrow key was pressed on a node.
 * - `draw`: timings for the first draw; null afterwards, so it never replays.
 * - `walk`: step numbers and the current step in Walk-through mode; null in Explore mode.
 * - `picked`: the spans picked for a custom export.
 */
export const SpanNodeActions = createContext<{
  failureSpanId: string | undefined;
  select: (id: string, additive: boolean) => void;
  toggleCollapse: (id: string) => void;
  move: (fromId: string, key: ArrowKey) => void;
  draw: Propagation | null;
  walk: { currentId: string | null; stepOf: Map<string, number> } | null;
  picked: Set<string>;
}>({
  failureSpanId: undefined,
  select: () => {},
  toggleCollapse: () => {},
  move: () => {},
  draw: null,
  walk: null,
  picked: new Set(),
});

/**
 * One icon and accent color per span kind. Full class names are written out so Tailwind can
 * find them. The icon carries the meaning too, so color is never the only signal.
 */
export const KIND_STYLE: Record<
  SpanKind,
  { icon: typeof Globe; label: string; text: string; tile: string; bar: string }
> = {
  browser: {
    icon: Globe,
    label: "Browser",
    text: "text-kind-browser",
    tile: "bg-kind-browser/12 text-kind-browser",
    bar: "bg-kind-browser",
  },
  http: {
    icon: Server,
    label: "HTTP",
    text: "text-kind-http",
    tile: "bg-kind-http/12 text-kind-http",
    bar: "bg-kind-http",
  },
  function: {
    icon: Braces,
    label: "Function",
    text: "text-kind-function",
    tile: "bg-kind-function/12 text-kind-function",
    bar: "bg-kind-function",
  },
  database: {
    icon: Database,
    label: "Database",
    text: "text-kind-database",
    tile: "bg-kind-database/12 text-kind-database",
    bar: "bg-kind-database",
  },
};

/** Formats a duration for display: whole milliseconds under a second, else seconds. */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Focuses the node of span `id`. `preventScroll` because the browser would scroll React Flow's
 * clipped container and shift the drawing; the explorer pans the graph instead.
 */
export function focusSpanNode(id: string): void {
  document
    .querySelector<HTMLElement>(`[data-span-id="${CSS.escape(id)}"]`)
    ?.focus({ preventScroll: true });
}

/**
 * A span in the graph: kind, name, status chip, `file:line` when recorded, and a bar showing when
 * it ran. The root cause is the only filled node; a dashed border marks an orphan.
 *
 * It is a real `<button>`, so Tab, Enter and Space work, and the arrow keys move between nodes.
 */
export function SpanNode({ data, selected }: NodeProps<SpanFlowNode>) {
  const { span, orphan, onFailurePath, hiddenChildren, offsetPct, widthPct } = data;
  const { failureSpanId, select, toggleCollapse, move, draw, walk, picked } =
    useContext(SpanNodeActions);
  const inExport = picked.has(span.id);
  const kind = KIND_STYLE[span.kind];
  const Icon = kind.icon;
  const failed = span.status === "error";
  const chip = statusChip(span);
  const rootCause = span.id === failureSpanId;
  const step = walk?.stepOf.get(span.id);
  const current = walk !== null && walk.currentId === span.id;
  // First draw: the card appears when the request reaches it; when the failure comes back up,
  // the root cause fills red, and each other step on the failing path flashes red as it passes.
  const appearAt = draw?.appear.get(span.id);
  const failAt = draw?.fail.get(span.id);
  const drawStyle =
    appearAt === undefined || !draw
      ? undefined
      : {
          animation:
            `devlens-node-in ${draw.fadeMs}ms ease-out ${appearAt}ms backwards` +
            (failAt === undefined
              ? ""
              : rootCause
                ? `, devlens-fail-fill 300ms ease-out ${failAt}ms backwards`
                : `, devlens-fail-flash 500ms ease-out ${failAt}ms`),
        };
  const summary = `${kind.label} · ${formatDuration(span.durationMs)}${chip ? ` · ${chip}` : ""}`;

  return (
    <>
      {/* Handles are where edges attach. The graph reads left to right (parent's right side to
          child's left side); a step into another lane in the same column connects vertically
          (bottom to top going down). toFlow names the sides on each edge. */}
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="opacity-0!"
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="opacity-0!"
      />
      <Handle
        id="bottom"
        type="target"
        position={Position.Bottom}
        isConnectable={false}
        className="opacity-0!"
      />
      <button
        type="button"
        data-testid={rootCause ? "span-node-error" : "span-node"}
        data-span-id={span.id}
        aria-current={selected ? "true" : undefined}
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
          "nodrag relative grid h-[88px] w-[264px] content-center gap-1.5 rounded-xl border bg-card px-3 text-left text-card-foreground shadow-sm outline-none transition-opacity",
          "focus-visible:ring-3 focus-visible:ring-ring/50",
          // The root cause is the only filled node, so the eye lands on one place.
          rootCause
            ? "border-foreground bg-foreground text-background shadow-[0_8px_20px_-8px_rgb(0_0_0/0.45)]"
            : onFailurePath
              ? "border-foreground/35"
              : "border-border",
          orphan && "border-dashed",
          selected && "ring-2 ring-foreground/60 ring-offset-2 ring-offset-background",
          rootCause && draw === null && "devlens-root-cause",
          walk !== null && step === undefined && "opacity-25",
          current && "ring-2 ring-foreground",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* The kind shows as a tinted icon tile (Browser blue, Server violet/teal, Database amber). */}
          <span
            aria-hidden
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-md",
              rootCause ? "bg-background/15" : kind.tile,
            )}
          >
            <Icon className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{span.name}</span>
          {chip && (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs leading-none",
                // Both pairs keep 4.5:1 contrast on the filled card.
                rootCause
                  ? "bg-status-error text-white dark:text-background"
                  : failed
                    ? "bg-status-error/15 text-status-error"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {/* A failed step's chip also carries the alert icon, so failure is never shown by its red
                  tint alone (README "Design tokens"). The root cause has its filled card and label instead. */}
              {failed && !rootCause && <AlertCircle aria-hidden className="size-3" />}
              {chip}
            </span>
          )}
        </span>
        <span
          className={cn(
            "flex min-w-0 items-center gap-1.5 text-xs",
            rootCause ? "text-background/75" : "text-muted-foreground",
          )}
        >
          <span className="shrink-0">{formatDuration(span.durationMs)}</span>
          {span.source && (
            <span
              className={cn(
                "min-w-0 truncate rounded-md px-1.5 py-0.5 font-mono text-xs leading-none",
                rootCause ? "bg-background/15" : "bg-muted",
              )}
            >
              {span.source.file.split("/").pop()}:{span.source.line}
            </span>
          )}
          {orphan && <span className="shrink-0">· parent missing</span>}
        </span>
        <span
          aria-hidden
          className={cn(
            "relative block h-1 overflow-hidden rounded-full",
            rootCause ? "bg-background/20" : "bg-muted",
          )}
        >
          <span
            className={cn(
              "absolute inset-y-0 rounded-full",
              rootCause ? "bg-background" : kind.bar,
            )}
            style={{ left: `${offsetPct}%`, width: `${widthPct}%` }}
          />
        </span>
        {step !== undefined && (
          <span
            aria-hidden
            className={cn(
              "absolute -right-2.5 -top-2.5 grid size-6 place-items-center rounded-full border text-xs font-bold",
              current
                ? "border-foreground bg-foreground text-background"
                : "bg-background text-muted-foreground",
            )}
          >
            {step}
          </span>
        )}
        {/* The button's accessible name is its visible text (so speech input can say "click
            DemoUser.create", WCAG 2.5.3) plus this, for what is shown only by colour or icon. */}
        <span className="sr-only">
          {` (${kind.label} span${failed ? ", failed" : ""}${rootCause ? ", root cause" : ""}${hiddenChildren > 0 ? `, ${hiddenChildren} hidden` : ""}${step ? `, step ${step}` : ""}${inExport ? ", picked for export" : ""})`}
        </span>
        {rootCause && (
          <span
            aria-hidden
            className="absolute -top-2.5 left-3 rounded-full bg-status-error px-2 py-0.5 text-xs font-semibold leading-none text-white dark:text-background"
          >
            Root cause
          </span>
        )}
        {failed && !chip && (
          <AlertCircle
            aria-hidden
            className={cn(
              "absolute right-2 top-2 size-4",
              rootCause ? "text-background" : "text-status-error",
            )}
          />
        )}
        {inExport && (
          <span
            aria-hidden
            className="absolute -bottom-2.5 left-3 rounded-full border border-foreground bg-background px-1.5 text-xs font-medium text-foreground"
          >
            Export
          </span>
        )}
        {hiddenChildren > 0 && (
          <span
            aria-hidden
            className="absolute -bottom-2.5 right-2 rounded-full border bg-background px-1.5 text-xs font-medium"
          >
            +{hiddenChildren}
          </span>
        )}
      </button>
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="opacity-0!"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="opacity-0!"
      />
      <Handle
        id="top"
        type="source"
        position={Position.Top}
        isConnectable={false}
        className="opacity-0!"
      />
    </>
  );
}
