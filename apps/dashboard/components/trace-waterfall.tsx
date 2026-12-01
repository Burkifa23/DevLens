"use client";

import { AlertCircle } from "lucide-react";
import { useMemo } from "react";
import type { StoredSpan } from "@devlenshq/shared";
import { failurePath, toWaterfall } from "@/lib/trace-graph";
import { formatDuration, KIND_STYLE } from "@/components/span-node";
import { cn } from "cn";

/**
 * The Timeline tab: one row per span (from `toWaterfall`), indented by depth, with a bar
 * showing when the span ran and for how long, relative to the whole trace (as in Jaeger or
 * Grafana Tempo).
 *
 * Bars use the span-kind accent, or red when the span failed. Each row is a button that
 * shares its selection with the graph, so clicking here selects the same span there.
 */
export function TraceWaterfall({
  spans,
  selected,
  onSelect,
}: {
  spans: StoredSpan[];
  selected: Set<string>;
  onSelect: (id: string, additive: boolean) => void;
}) {
  const rows = useMemo(() => toWaterfall(spans), [spans]);
  // The root cause's bar is solid foreground, like its filled node in the graph; other failed
  // spans keep their kind colour and the red icon, so red doesn't flood the timeline.
  const rootCauseId = useMemo(() => failurePath(spans).at(-1)?.id, [spans]);

  return (
    <ol aria-label="Timeline" className="grid gap-1">
      {rows.map(({ span, depth, offsetPct, widthPct }) => {
        const failed = span.status === "error";
        const isSelected = selected.has(span.id);
        return (
          <li key={span.id}>
            <button
              type="button"
              aria-pressed={isSelected}
              onClick={(e) => onSelect(span.id, e.shiftKey)}
              className={cn(
                "grid w-full grid-cols-1 items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted md:grid-cols-[minmax(0,16rem)_1fr] md:gap-3",
                "focus-visible:ring-3 focus-visible:ring-ring/50",
                isSelected && "bg-muted ring-1 ring-primary",
              )}
            >
              {/* Indent by depth, capped so deep traces don't push names off screen. */}
              <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${Math.min(depth, 8) * 0.75}rem` }}>
                {failed && <AlertCircle aria-label="failed" className="size-3.5 shrink-0 text-status-error" />}
                <span className="truncate">{span.name}</span>
              </span>
              <span className="relative h-4 rounded-sm bg-muted/60" aria-hidden>
                <span
                  className={cn("absolute inset-y-0 rounded-sm", span.id === rootCauseId ? "bg-foreground" : KIND_STYLE[span.kind].bar)}
                  style={{ left: `${offsetPct}%`, width: `${widthPct}%` }}
                />
              </span>
              <span className="sr-only">
                starts at {offsetPct.toFixed(1)}% of the trace, lasts {formatDuration(span.durationMs)}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
