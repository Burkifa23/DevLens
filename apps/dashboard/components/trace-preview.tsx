"use client";

import "@xyflow/react/dist/style.css";
import { ReactFlow, useReactFlow, type Node } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StoredSpan } from "@devlenshq/shared";
import { LaneBand, laneBands, styleEdges } from "@/components/lane-band";
import { SpanNode, SpanNodeActions } from "@/components/span-node";
import { prefersReducedMotion, REPLAY_STEP_MS } from "@/components/walk-through";
import { explainSteps } from "@/lib/explain";
import { toFlow } from "@/lib/trace-graph";

// Defined once, outside the component: React Flow warns if nodeTypes is a new object each render.
const nodeTypes = { span: SpanNode, lane: LaneBand };
const noop = () => {};
/**
 * An empty draw-delay map: "the draw-in is running, with no delays". It switches off the two
 * endless animations that follow the draw-in in the explorer (the flowing dashes and the
 * root-cause pulse), so the preview stops moving once its story is told. Motion that starts on
 * its own and never ends would fail WCAG 2.2.2 (Pause, Stop, Hide) on the landing page.
 */
const STILL = new Map<string, number>();
/** The preview never has a custom export. */
const NONE_PICKED = new Set<string>();

/** Below this canvas width the whole graph would be too small to read. */
const NARROW_PX = 640;

/**
 * On a narrow canvas, frames only the last three spans of the failing path (where it breaks)
 * at a readable size instead of shrinking the whole graph. Must render inside <ReactFlow>.
 */
function FitFailingEnd({ ids, target }: { ids: string[]; target: React.RefObject<HTMLElement | null> }) {
  const { fitView } = useReactFlow();
  // No `useNodesInitialized` gate: it never turns true with the handle-less lane bands, and the
  // nodes have explicit sizes, so fitting works straight away.
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Runs just after React Flow's own first fit (the `fitView` prop), so it isn't overridden.
    const fit = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void fitView(el.clientWidth < NARROW_PX ? { nodes: ids.slice(-3).map((id) => ({ id })), padding: 0.15 } : { padding: 0.1 });
      }, 50);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [ids, target, fitView]);
  return null;
}

/**
 * The landing page's moving picture: a read-only lane graph of `spans` that plays the
 * walk-through once, a step every 1.6 s, with the current step's sentence as a caption.
 * With reduced motion it jumps straight to the last step (the root cause) instead.
 *
 * It reuses the explorer's pieces (`toFlow`, `SpanNode`, lane bands, `styleEdges`,
 * `explainSteps`), so what a visitor sees is exactly what the real explorer draws. The graph
 * itself is `inert`: it can't be panned, clicked or tabbed into, so keyboard and screen-reader
 * users go straight to the caption and the links around it.
 */
export function TracePreview({ spans }: { spans: StoredSpan[] }) {
  const steps = useMemo(() => explainSteps(spans), [spans]);
  const flow = useMemo(() => toFlow(spans, { collapsed: new Set(), focusFailure: false }), [spans]);
  const [index, setIndex] = useState(0);

  // One timer per step (cleared on unmount). Under reduced motion the first timer fires at once
  // and jumps to the end, so the page shows the final state without animating to it.
  useEffect(() => {
    if (index >= steps.length - 1) return;
    const reduced = prefersReducedMotion();
    const timer = setTimeout(() => setIndex(reduced ? steps.length - 1 : index + 1), reduced ? 0 : REPLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [index, steps.length]);

  const nodes: Node[] = useMemo(() => [...laneBands(flow.nodes.length), ...flow.nodes], [flow.nodes]);
  const edges = useMemo(() => {
    const onPath = new Set(flow.nodes.filter((n) => n.data.onFailurePath).map((n) => n.id));
    return styleEdges(flow.edges, new Map(spans.map((s) => [s.id, s])), onPath, STILL);
  }, [flow, spans]);
  const step = steps[index];
  const frameRef = useRef<HTMLDivElement>(null);
  const pathIds = useMemo(() => steps.map((s) => s.spanId), [steps]);
  const walk = useMemo(
    () => (step ? { currentId: step.spanId, stepOf: new Map(steps.map((s, i) => [s.spanId, i + 1])) } : null),
    [step, steps],
  );

  return (
    <figure className="grid gap-3">
      <div ref={frameRef} inert className="h-56 overflow-hidden rounded-xl border bg-card [color-scheme:light_dark] sm:h-80">
        <SpanNodeActions.Provider
          value={{ failureSpanId: steps.at(-1)?.spanId, select: noop, toggleCollapse: noop, move: noop, drawDelays: STILL, walk, picked: NONE_PICKED }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            minZoom={0.1}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            panOnDrag={false}
            zoomOnScroll={false}
            zoomOnPinch={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            proOptions={{ hideAttribution: true }}
          >
            <FitFailingEnd ids={pathIds} target={frameRef} />
          </ReactFlow>
        </SpanNodeActions.Provider>
      </div>
      {step && (
        <figcaption aria-live="polite" className="min-h-[4.5rem] text-sm leading-relaxed sm:min-h-12">
          <span className="mr-2 font-mono text-xs text-muted-foreground">
            {index + 1}/{steps.length}
          </span>
          <span className={step.rootCause ? "text-status-error" : undefined}>{step.text}</span>
        </figcaption>
      )}
    </figure>
  );
}
