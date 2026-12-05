"use client";

import { AlertCircle } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type { StoredSpan } from "@devlenshq/shared";
import { timeTicks } from "@/lib/shortcuts";
import { failurePath, toWaterfall } from "@/lib/trace-graph";
import { formatDuration, KIND_STYLE } from "@/components/span-node";
import { cn } from "cn";

/**
 * The Timeline tab: one row per span (from `toWaterfall`), indented by depth, with a bar
 * showing when the span ran and for how long, relative to the whole trace (as in Jaeger or
 * Grafana Tempo).
 *
 * A time axis on top gives the bars a scale (round ticks from `timeTicks`), and each row shows
 * its duration. Bars use the span-kind accent; the root cause's bar is the one red bar (where
 * it broke), and failed spans carry a red icon. Each row is a button that
 * inspects the span (shift-click picks it for export), shared with the graph.
 */
export function TraceWaterfall({
  spans,
  selected,
  onSelect,
  walk = null,
}: {
  spans: StoredSpan[];
  selected: Set<string>;
  onSelect: (id: string, additive: boolean) => void;
  /**
   * In Walk-through mode: each step's number and the current step, so the timeline follows along.
   */
  walk?: { currentId: string | null; stepOf: Map<string, number> } | null;
}) {
  const rows = useMemo(() => toWaterfall(spans), [spans]);
  // Keep the current step's row in view as the walk-through moves (instantly under reduced motion).
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!walk?.currentId) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-span-id="${CSS.escape(walk.currentId)}"]`,
    );
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
  }, [walk?.currentId]);
  // The root cause's bar is solid foreground, like its filled node in the graph; other failed
  // spans keep their kind colour and the red icon, so red doesn't flood the timeline.
  const rootCauseId = useMemo(() => failurePath(spans).at(-1)?.id, [spans]);
  // The whole trace, first start to last end: the axis's 100%.
  const totalMs = useMemo(() => {
    const start = (s: StoredSpan) => Date.parse(s.startTime);
    return spans.length === 0
      ? 0
      : Math.max(...spans.map((s) => start(s) + s.durationMs)) - Math.min(...spans.map(start));
  }, [spans]);
  const ticks = timeTicks(totalMs);

  return (
    <>
      {/* The axis: decorative (each row's screen-reader text already says when it ran). */}
      <div
        aria-hidden
        className="grid grid-cols-1 gap-1 px-2 pb-1 text-xs text-muted-foreground tabular-nums md:grid-cols-[minmax(0,16rem)_1fr] md:gap-3"
      >
        <span className="hidden md:block" />
        <span className="relative h-4 border-b">
          {ticks.map((t, i) => (
            <span
              key={t}
              className="absolute top-0"
              style={{
                left: `${totalMs === 0 ? 0 : (t / totalMs) * 100}%`,
                // Keep the end labels inside the axis.
                transform:
                  i === 0
                    ? undefined
                    : t === totalMs || t / totalMs > 0.9
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
              }}
            >
              {formatDuration(t)}
            </span>
          ))}
        </span>
      </div>
      <ol ref={listRef} aria-label="Timeline" className="grid gap-1">
        {rows.map(({ span, depth, offsetPct, widthPct }) => {
          const failed = span.status === "error";
          const isSelected = selected.has(span.id);
          const step = walk?.stepOf.get(span.id);
          const current = walk !== null && walk.currentId === span.id;
          return (
            <li key={span.id} data-span-id={span.id} aria-current={current ? "step" : undefined}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={(e) => onSelect(span.id, e.shiftKey)}
                className={cn(
                  "grid w-full grid-cols-1 items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted md:grid-cols-[minmax(0,16rem)_1fr] md:gap-3",
                  "focus-visible:ring-3 focus-visible:ring-ring/50",
                  isSelected && "bg-muted ring-1 ring-primary",
                  // As in the graph: steps off the failing path fade back during the walk-through.
                  walk !== null && step === undefined && "opacity-40",
                )}
              >
                {/* Indent by depth, capped so deep traces don't push names off screen. */}
                <span
                  className="flex min-w-0 items-center gap-1.5"
                  style={{ paddingLeft: `${Math.min(depth, 8) * 0.75}rem` }}
                >
                  {step !== undefined && (
                    // The step number, as on the graph's cards: filled for the current step.
                    <span
                      aria-label={`step ${step}`}
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-full border text-[0.65rem] font-semibold tabular-nums",
                        current
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {step}
                    </span>
                  )}
                  {failed && (
                    <AlertCircle
                      aria-label="failed"
                      className="size-3.5 shrink-0 text-status-error"
                    />
                  )}
                  <span className={cn("truncate", span.id === rootCauseId && "font-semibold")}>
                    {span.name}
                  </span>
                  {span.id === rootCauseId && <span className="sr-only">(root cause)</span>}
                  <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">
                    {formatDuration(span.durationMs)}
                  </span>
                </span>
                <span className="relative h-4 rounded-sm bg-muted/60" aria-hidden>
                  <span
                    className={cn(
                      "absolute inset-y-0 rounded-sm",
                      span.id === rootCauseId ? "bg-status-error" : KIND_STYLE[span.kind].bar,
                    )}
                    style={{ left: `${offsetPct}%`, width: `${widthPct}%` }}
                  />
                </span>
                <span className="sr-only">
                  starts at {offsetPct.toFixed(1)}% of the trace, lasts{" "}
                  {formatDuration(span.durationMs)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
