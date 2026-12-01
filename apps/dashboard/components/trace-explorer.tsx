"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, MiniMap, ReactFlow, useNodesInitialized, useReactFlow, type Edge, type Node } from "@xyflow/react";
import { Copy, Download, Play, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { StoredSpan } from "@devlens/shared";
import { Button } from "@/components/ui/button";
import { SpanInspector } from "@/components/span-inspector";
import { LaneBand, type LaneFlowNode } from "@/components/lane-band";
import { focusSpanNode, SpanNode, SpanNodeActions, type ArrowKey, type SpanFlowNode } from "@/components/span-node";
import { TraceWaterfall } from "@/components/trace-waterfall";
import { prefersReducedMotion, REPLAY_STEP_MS, WalkThrough } from "@/components/walk-through";
import { explainSteps } from "@/lib/explain";
import { drawDelayMs } from "@/lib/live";
import { edgeLabel } from "@/lib/span-labels";
import {
  COLUMN_GAP, defaultCollapsed, failurePath, LANE_HEIGHT, LANES, laneOf, neighbour, NODE_HEIGHT, NODE_WIDTH, spanDepths, toFlow,
} from "@/lib/trace-graph";
import { cn } from "cn";

// Defined once, outside the component: React Flow warns if nodeTypes is a new object each render.
const nodeTypes = { span: SpanNode, lane: LaneBand };

/** How far lane bands reach past the first and last column, in pixels. */
const LANE_PAD = 32;

/**
 * One background band per lane (Browser, Server, Database), wide enough for `columns` columns.
 * Bands are React Flow nodes so they pan and zoom with the graph; they sit behind the spans
 * and let pointer events through.
 */
function laneBands(columns: number): LaneFlowNode[] {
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
 * How long the first-draw animation styles stay on (Task 14): the longest draw is an 800 ms delay,
 * 200 ms of fade-in and 400 ms of red, so 1.5 s covers it. After that, nodes that appear on
 * expand or focus changes show up at once instead of replaying the draw.
 */
const DRAW_IN_MS = 1500;

/**
 * How the graph fits its canvas. The lane layout is always three lanes tall but grows wider
 * with every span, so "fit everything" on a long trace or a phone would shrink nodes until
 * their text is unreadable. `minZoom` stops the fit at half size; beyond that you pan (or use
 * the minimap) to see the rest.
 */
const FIT_VIEW = { padding: 0.2, minZoom: 0.5 };

type ExportState = { status: "idle" | "pending" | "done" | "error"; message?: string };

/**
 * Re-fits the graph whenever its container changes size. React Flow fits the view once, at
 * mount, and the canvas can still be narrow then (before the page layout settles), which left
 * the graph squashed against the left edge. Must render inside <ReactFlow> to use its instance.
 */
function RefitOnResize({ target }: { target: RefObject<HTMLElement | null> }) {
  const { fitView } = useReactFlow();
  const nodesReady = useNodesInitialized();
  useEffect(() => {
    const element = target.current;
    if (!element || !nodesReady) return;
    let frame = 0;
    // Wait one frame so the fit uses the settled size, not a size mid-layout.
    const refit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void fitView(FIT_VIEW));
    };
    const observer = new ResizeObserver(refit);
    observer.observe(element); // also fires once immediately, giving the first fit
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target, fitView, nodesReady]);
  return null;
}

/**
 * In Walk-through mode, keeps the current step's node in view: pans (without zooming) so it is
 * centred, smoothly unless the user asked for reduced motion. Must render inside <ReactFlow>.
 */
function FollowStep({ nodeId }: { nodeId: string | null }) {
  const { getNode, getZoom, setCenter } = useReactFlow();
  useEffect(() => {
    const node = nodeId ? getNode(nodeId) : undefined;
    if (!node) return;
    void setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + NODE_HEIGHT / 2, {
      zoom: getZoom(),
      duration: prefersReducedMotion() ? 0 : 400,
    });
  }, [nodeId, getNode, getZoom, setCenter]);
  return null;
}

/** What each failed context request means for the user. */
const EXPORT_ERRORS: Record<number, string> = {
  401: "Your session has expired. Sign in again, then retry.",
  404: "This trace no longer exists or isn't yours.",
  400: "The selection is not part of this trace. Clear it and try again.",
};

/**
 * The interactive trace explorer (plan Task 10): a React Flow graph and a timeline of one
 * trace, a side panel for the selected spans, and the AI context export.
 *
 * - Graph: Task 9's `toFlow` lays it out. "Focus failing path" (on by default when something
 *   failed) shows only the root→failure chain. Double-click a node to collapse its children;
 *   big traces start with their successful branches collapsed (`defaultCollapsed`).
 * - Selection: click selects one span; shift-click adds or removes one. The graph and the
 *   timeline share this one selection.
 * - Export: "Copy context for AI" and "Download JSON" both fetch the authenticated context
 *   endpoint (`contextUrl`) with the current selection and use its JSON unchanged. The
 *   browser never builds the export itself: one server builder means one place enforcing
 *   ownership, sanitizing and source-link rules. A failed request shows an error and copies
 *   nothing, so stale context is never handed to an agent.
 *
 * @param spans all spans of one trace the server has already authorized
 * @param sourceLinks span id → GitHub URL, built and validated on the server
 * @param contextUrl this trace's `/api/projects/:projectId/traces/:traceId/context` URL
 * @param demo the public `/demo` sample: no export (there is no stored trace to export and no
 *   session), just a sign-up link in its place. `contextUrl` is unused.
 */
export function TraceExplorer({
  spans,
  sourceLinks,
  contextUrl,
  demo = false,
}: {
  spans: StoredSpan[];
  sourceLinks: Record<string, string>;
  contextUrl: string;
  demo?: boolean;
}) {
  const hasError = useMemo(() => failurePath(spans).length > 0, [spans]);
  const failureSpanId = useMemo(() => failurePath(spans).at(-1)?.id, [spans]);
  // Spans that have children, so the inspector only offers "collapse" where it does something.
  const collapsible = useMemo(() => {
    const depths = spanDepths(spans);
    return new Set(spans.filter((s) => depths.get(s.id)! > 0).map((s) => s.parentSpanId!));
  }, [spans]);

  const [focusFailure, setFocusFailure] = useState(hasError);
  const [collapsed, setCollapsed] = useState(() => defaultCollapsed(spans));
  const [selected, setSelected] = useState<string[]>([]);
  const [tab, setTab] = useState<"graph" | "timeline">("graph");
  // Walk-through (only offered when something failed): which step is shown, and whether Replay
  // is stepping through on its own.
  const steps = useMemo(() => explainSteps(spans), [spans]);
  const [mode, setMode] = useState<"explore" | "walk">("explore");
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({ status: "idle" });
  // Task 14 draw-in: on for the first second after the explorer opens, then off for good.
  const [drawIn, setDrawIn] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setDrawIn(false), DRAW_IN_MS);
    return () => clearTimeout(timer);
  }, []);
  const canvasRef = useRef<HTMLElement>(null);

  // Replay: one timer per step. The cleanup clears it whenever the step changes, Replay stops,
  // the mode changes or the explorer unmounts, so a timer can never fire on stale state.
  useEffect(() => {
    if (!playing || stepIndex >= steps.length - 1) return;
    const timer = setTimeout(() => {
      const next = stepIndex + 1;
      setStepIndex(next);
      if (next === steps.length - 1) setPlaying(false); // reached the root cause: Replay is done
    }, REPLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, stepIndex, steps.length]);

  function showMode(next: "explore" | "walk") {
    setMode(next);
    setPlaying(false);
    if (next === "walk") setTab("graph"); // the walk-through highlights nodes in the graph
  }

  /** Jumps to a step by hand, which also stops Replay. */
  function goToStep(i: number) {
    setPlaying(false);
    setStepIndex(Math.max(0, Math.min(steps.length - 1, i)));
  }

  /** Replay: start the walk-through from step 1; autoplay unless reduced motion is on. */
  function replay() {
    if (playing) return setPlaying(false);
    setMode("walk");
    setTab("graph");
    setStepIndex(0);
    setPlaying(!prefersReducedMotion());
  }

  const walk = useMemo(
    () =>
      mode === "walk" && steps.length > 0
        ? { currentId: steps[stepIndex].spanId, stepOf: new Map(steps.map((st, i) => [st.spanId, i + 1])) }
        : null,
    [mode, steps, stepIndex],
  );

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  function select(id: string, additive: boolean) {
    // In Walk-through mode a click on a step's node jumps to that step instead of selecting.
    if (walk) {
      const step = walk.stepOf.get(id);
      if (step !== undefined) goToStep(step - 1);
      return;
    }
    setSelected((current) => {
      if (!additive) return current.length === 1 && current[0] === id ? [] : [id];
      return current.includes(id) ? current.filter((s) => s !== id) : [...current, id];
    });
    setExportState({ status: "idle" }); // a new selection means a different export
  }

  function toggleCollapse(id: string) {
    if (!collapsible.has(id)) return;
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const flow = useMemo(() => toFlow(spans, { collapsed, focusFailure }), [spans, collapsed, focusFailure]);
  const spanNodes: SpanFlowNode[] = useMemo(
    () => flow.nodes.map((n) => ({ ...n, type: "span" as const, selected: selectedSet.has(n.id) })),
    [flow.nodes, selectedSet],
  );
  const nodes: Node[] = useMemo(() => [...laneBands(spanNodes.length), ...spanNodes], [spanNodes]);
  const spanById = useMemo(() => new Map(spans.map((s) => [s.id, s])), [spans]);

  /** Arrow keys on a node: move focus to the neighbouring node in the lane layout. */
  function move(fromId: string, key: ArrowKey) {
    const to = neighbour(flow.nodes, fromId, key);
    if (to) focusSpanNode(to);
  }
  const onPath = useMemo(() => new Set(flow.nodes.filter((n) => n.data.onFailurePath).map((n) => n.id)), [flow.nodes]);
  const depths = useMemo(() => spanDepths(spans), [spans]);
  const drawDelays = useMemo(
    () => (drawIn ? new Map(spans.map((s) => [s.id, drawDelayMs(depths.get(s.id) ?? 0)])) : null),
    [drawIn, spans, depths],
  );
  const edges: Edge[] = useMemo(
    () =>
      flow.edges.map((e) => {
        const failing = onPath.has(e.source) && onPath.has(e.target);
        // During the first draw an edge fades in with its child node; a failing edge turns red after.
        const delay = drawDelays?.get(e.target);
        const animation =
          delay === undefined
            ? undefined
            : `devlens-fade-in 200ms ease-out ${delay}ms backwards` +
              (failing ? `, devlens-fail-stroke 400ms ease-out ${delay + 200}ms backwards` : "");
        const style = { ...(failing && { stroke: "var(--status-error)", strokeWidth: 2 }), ...(animation && { animation }) };
        // Only edges that cross lanes get a label: those are the real hops (browser → server is
        // the HTTP request, server → database is the query). Same-lane edges are in-process calls,
        // and their label would repeat the next hop's in a gap too narrow to read.
        const crossesLane = laneOf(spanById.get(e.source)!.kind) !== laneOf(spanById.get(e.target)!.kind);
        const label = (crossesLane && edgeLabel(spanById.get(e.target)!)) || undefined;
        return {
          ...e,
          type: "smoothstep",
          style,
          label,
          // The label fades in with its edge, so it never appears before the nodes it joins.
          labelStyle: { fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 11, ...(delay !== undefined && { animation: `devlens-fade-in 200ms ease-out ${delay}ms backwards` }) },
          labelBgStyle: delay !== undefined ? { animation: `devlens-fade-in 200ms ease-out ${delay}ms backwards` } : undefined,
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 4,
          // After the draw-in, the failing path's dashes flow towards the failure (React Flow's
          // built-in "animated" edge; the global reduced-motion rule stops it).
          animated: failing && !drawDelays,
        };
      }),
    [flow.edges, onPath, drawDelays, spanById],
  );

  // A selection without the failing span exports little; the status line says so.
  const missingFailure =
    selected.length > 0 && failureSpanId && !selectedSet.has(failureSpanId)
      ? spans.find((s) => s.id === failureSpanId)
      : undefined;

  const selectedSpans = useMemo(
    () =>
      spans
        .filter((s) => selectedSet.has(s.id))
        .sort((a, b) => depths.get(a.id)! - depths.get(b.id)! || Date.parse(a.startTime) - Date.parse(b.startTime)),
    [spans, selectedSet, depths],
  );

  /**
   * Fetches the context for the current selection, as JSON or as the Markdown prompt
   * (the same JSON wrapped by the server), or reports why it couldn't.
   */
  async function fetchContext(format: "json" | "markdown"): Promise<string | null> {
    // No selection → no `spans` parameter → the server's default (failure path, else all).
    const query = new URLSearchParams(format === "markdown" ? { format } : {});
    if (selected.length > 0) query.set("spans", selected.join(","));
    const url = query.size > 0 ? `${contextUrl}?${query}` : contextUrl;
    setExportState({ status: "pending" });
    try {
      const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) {
        setExportState({ status: "error", message: EXPORT_ERRORS[res.status] ?? `Export failed (HTTP ${res.status}).` });
        return null;
      }
      return await res.text(); // used unchanged: no client-side editing of the export
    } catch {
      setExportState({ status: "error", message: "Couldn't reach the dashboard. Check your connection and retry." });
      return null;
    }
  }

  async function copyContext() {
    const prompt = await fetchContext("markdown");
    if (prompt === null) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setExportState({ status: "done", message: "Context copied as a prompt. Paste it into your AI coding agent." });
    } catch {
      setExportState({ status: "error", message: "The browser blocked clipboard access. Use Download JSON instead." });
    }
  }

  async function downloadContext() {
    const json = await fetchContext("json");
    if (json === null) return;
    const href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = `devlens-${spans[0]?.traceId ?? "trace"}.json`;
    link.click();
    URL.revokeObjectURL(href);
    setExportState({ status: "done", message: "Context downloaded." });
  }

  const pending = exportState.status === "pending";

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="tablist" aria-label="Trace view" className="inline-flex rounded-lg border p-0.5">
          {(["graph", "timeline"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`panel-${t}`}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                tab === t ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {t === "graph" ? "Graph" : "Timeline"}
            </button>
          ))}
        </div>

        {steps.length > 0 && (
          <div className="flex items-center gap-2">
            <div role="radiogroup" aria-label="Mode" className="inline-flex rounded-lg border p-0.5">
              {(["explore", "walk"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => showMode(m)}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    mode === m ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {m === "explore" ? "Explore" : "Walk through"}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={replay} aria-label={playing ? "Stop replay" : "Replay"}>
              {playing ? <Square aria-hidden /> : <Play aria-hidden />} {playing ? "Stop" : "Replay"}
            </Button>
          </div>
        )}

        <label className={cn("flex items-center gap-2 text-sm", !hasError && "text-muted-foreground")}>
          <input
            type="checkbox"
            checked={focusFailure && hasError}
            disabled={!hasError}
            onChange={(e) => setFocusFailure(e.target.checked)}
            className="size-4 accent-current"
          />
          Focus failing path
        </label>

        {!demo && (
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            <Button type="button" variant="outline" size="sm" onClick={copyContext} disabled={pending}>
              <Copy aria-hidden /> Copy context for AI
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={downloadContext} disabled={pending}>
              <Download aria-hidden /> Download JSON
            </Button>
          </div>
        )}
      </div>

      {demo ? (
        <p className="min-h-5 text-sm text-muted-foreground">
          <Link href="/signup" className="font-medium text-foreground underline underline-offset-4">
            Sign up
          </Link>{" "}
          to export a failure like this for your AI agent.
        </p>
      ) : (
      <p
        role="status"
        aria-live="polite"
        className={cn("min-h-5 text-sm", exportState.status === "error" ? "text-status-error" : "text-muted-foreground")}
      >
        {exportState.status === "pending"
          ? "Preparing context…"
          : (exportState.message ??
            (selected.length > 0
              ? `Export will include the ${selected.length} selected span${selected.length === 1 ? "" : "s"}.` +
                (missingFailure ? ` It leaves out the failing span (${missingFailure.name}). Deselect everything to export the failing path.` : "")
              : hasError
                ? "Export will include the failing path."
                : "Export will include every span."))}
      </p>
      )}

      {/* Side by side from md up; below md the inspector stacks under the canvas. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          {tab === "graph" ? (
            // React Flow 13 colors itself with CSS light-dark(), which follows color-scheme:
            // "light dark" makes the canvas follow the OS setting, like the rest of the dashboard.
            <section
              ref={canvasRef}
              id="panel-graph"
              role="tabpanel"
              aria-labelledby="tab-graph"
              className="h-96 overflow-hidden rounded-lg border [color-scheme:light_dark]"
            >
              <SpanNodeActions.Provider value={{ failureSpanId, select, toggleCollapse, move, drawDelays, walk }}>
                <ReactFlow
                  // Remount when focus changes so the view re-fits the new set of nodes.
                  key={String(focusFailure)}
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  fitView
                  fitViewOptions={FIT_VIEW}
                  minZoom={0.1}
                  // Read-only graph: selection is our own state, nodes are buttons (focusable),
                  // and double-click collapses instead of zooming.
                  nodesDraggable={false}
                  nodesConnectable={false}
                  elementsSelectable={false}
                  nodesFocusable={false}
                  edgesFocusable={false}
                  zoomOnDoubleClick={false}
                  // React Flow gives unselectable nodes `pointer-events: none` unless a click
                  // handler exists. The node's own <button> handles clicks (and keyboard), so
                  // this empty handler only keeps pointer events switched on.
                  onNodeClick={() => {}}
                >
                  <RefitOnResize target={canvasRef} />
                  {walk && <FollowStep nodeId={walk.currentId} />}
                  <Background />
                  <Controls showInteractive={false} />
                  <MiniMap
                    // Hidden on phones, where it would cover most of the graph. Top right, because the
                    // failure usually ends bottom right (last column, Database lane) and browser spans
                    // come first, so the top-right corner is the emptiest.
                    position="top-right"
                    // Small: the lane canvas is short, and a big minimap would hide nodes.
                    style={{ width: 120, height: 80 }}
                    className="hidden md:block"
                    pannable
                    zoomable
                    ariaLabel="Trace overview"
                    nodeColor={(n) =>
                      n.type !== "span"
                        ? "transparent"
                        : (n as SpanFlowNode).data.span.status === "error"
                          ? "var(--status-error)"
                          : "var(--muted-foreground)"
                    }
                  />
                </ReactFlow>
              </SpanNodeActions.Provider>
            </section>
          ) : (
            <section id="panel-timeline" role="tabpanel" aria-labelledby="tab-timeline" className="rounded-lg border p-2">
              <TraceWaterfall spans={spans} selected={selectedSet} onSelect={select} />
            </section>
          )}
        </div>

        {walk ? (
          <WalkThrough steps={steps} index={stepIndex} onIndex={goToStep} sourceLinks={sourceLinks} />
        ) : (
          <SpanInspector
            spans={selectedSpans}
            sourceLinks={sourceLinks}
            collapsible={collapsible}
            collapsed={collapsed}
            onToggleCollapse={toggleCollapse}
          />
        )}
      </div>
    </div>
  );
}
