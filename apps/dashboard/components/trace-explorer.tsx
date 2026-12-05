"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import { CircleHelp, Copy, Download } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { StoredSpan } from "@devlenshq/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { SpanInspector } from "@/components/span-inspector";
import { LaneBand, laneBands, styleEdges } from "@/components/lane-band";
import {
  focusSpanNode,
  formatDuration,
  KIND_STYLE,
  SpanNode,
  SpanNodeActions,
  type ArrowKey,
  type SpanFlowNode,
} from "@/components/span-node";
import { statusChip } from "@/lib/span-labels";
import { TraceWaterfall } from "@/components/trace-waterfall";
import {
  nextReplayStep,
  prefersReducedMotion,
  REPLAY_HOLD_MS,
  REPLAY_STEP_MS,
  replayAutoplays,
  WalkThrough,
} from "@/components/walk-through";
import { explainSteps } from "@/lib/explain";
import { SHORTCUTS, shortcutAction, shortcutInScope } from "@/lib/shortcuts";
import { propagation } from "@/lib/live";
import {
  defaultCollapsed,
  failurePath,
  neighbour,
  NODE_WIDTH,
  spanDepths,
  toFlow,
} from "@/lib/trace-graph";
import { cn } from "cn";

// Defined once, outside the component: React Flow warns if nodeTypes is a new object each render.
const nodeTypes = { span: SpanNode, lane: LaneBand };

/** A little rest after the first draw before anything else moves (the landing's autoplay). */
const AFTER_DRAW_MS = 200;

/** Where the guide's "Single-key shortcuts" switch is remembered, per browser ("off" = off). */
const SHORTCUTS_STORAGE_KEY = "devlens:shortcuts";

/**
 * The saved shortcuts switch: on unless this browser turned it off (or on the server, or with
 * storage blocked).
 */
function readShortcutsPref(): boolean {
  try {
    return typeof window === "undefined" || localStorage.getItem(SHORTCUTS_STORAGE_KEY) !== "off";
  } catch {
    // Storage blocked (private mode, settings): shortcuts stay on, nothing is remembered.
    return true;
  }
}

/**
 * How the graph fits its canvas. The lane layout is always three lanes tall but grows wider
 * with every span, so "fit everything" on a long trace or a phone would shrink nodes until
 * their text is unreadable. `minZoom` stops the fit at three-quarter size (titles stay about
 * 11 px); beyond that you pan (or use the minimap). `maxZoom` 1 keeps a short trace at its real
 * size instead of blowing it up. The compact lane layout means a typical failing path fits a
 * desktop canvas at full size.
 */
const FIT_VIEW = { padding: 0.12, minZoom: 0.75, maxZoom: 1 };

/**
 * The landing page's fit: the whole failing path, root cause included, at whatever size fits
 * its narrower canvas. There it is a picture of the product, so seeing every step beats reading
 * each title at full size; a phone still pans (`showNode`) when even half size is too wide.
 */
const LANDING_FIT_VIEW = { padding: 0.08, minZoom: 0.5, maxZoom: 1 };

/**
 * Pans sideways so span `id` is in view without showing empty canvas past either end of the
 * graph: the node is centred when there is room, else the view stops at the graph's edge. So
 * the root cause (the last column) opens at the right edge with the path leading up to it
 * visible, instead of centred next to half a canvas of nothing. Zoom and vertical position stay.
 */
function showNode(flow: ReactFlowInstance, id: string, canvasWidth: number, duration = 0): void {
  const node = flow.getNode(id);
  if (!node || canvasWidth === 0) return;
  const { y, zoom } = flow.getViewport();
  const bounds = flow.getNodesBounds(flow.getNodes());
  const visible = canvasWidth / zoom;
  const pad = 32;
  const min = bounds.x - pad;
  const max = bounds.x + bounds.width + pad - visible;
  const centred = node.position.x + NODE_WIDTH / 2 - visible / 2;
  const left = max < min ? (min + max) / 2 : Math.min(Math.max(centred, min), max);
  void flow.setViewport({ x: -left * zoom, y, zoom }, { duration });
}

type ExportState = { status: "idle" | "pending" | "done" | "error"; message?: string };

/**
 * Re-fits the graph whenever its container changes size. React Flow fits the view once, at
 * mount, and the canvas can still be narrow then (before the page layout settles), which left
 * the graph squashed against the left edge. Must render inside <ReactFlow> to use its instance.
 *
 * When the whole graph doesn't fit (the fit stopped at `minZoom`, e.g. on a phone), it pans to
 * `focusId` instead, the root cause (`showNode`), so the page opens on the part that matters
 * rather than on whatever happens to sit in the middle.
 */
function RefitOnResize({
  target,
  focusId,
  fit = FIT_VIEW,
}: {
  target: RefObject<HTMLElement | null>;
  focusId?: string;
  fit?: typeof FIT_VIEW;
}) {
  const flow = useReactFlow();
  const { fitView, getZoom } = flow;
  // No `useNodesInitialized` gate: it never turns true once the handle-less lane bands are in
  // the graph, and it isn't needed, because every node has an explicit width and height.
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Wait until just after React Flow's own first fit (the `fitView` prop) and the settled size,
    // so this fit (and the root-cause centring) isn't overridden by it.
    const refit = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          (frame = requestAnimationFrame(() => {
            void fitView(fit).then(() => {
              if (!focusId || getZoom() > fit.minZoom + 0.001) return; // everything fits
              showNode(flow as unknown as ReactFlowInstance, focusId, element.clientWidth);
            });
          })),
        50,
      );
    };
    const observer = new ResizeObserver(refit);
    observer.observe(element); // also fires once immediately, giving the first fit
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [target, fitView, focusId, getZoom, flow, fit]);
  return null;
}

/**
 * In Walk-through mode, keeps the current step's node in view (`showNode`: pans sideways, no
 * zoom), smoothly unless the user asked for reduced motion. Must render inside <ReactFlow>.
 */
function FollowStep({
  nodeId,
  target,
}: {
  nodeId: string | null;
  target: RefObject<HTMLElement | null>;
}) {
  const flow = useReactFlow();
  useEffect(() => {
    if (!nodeId) return;
    showNode(
      flow as unknown as ReactFlowInstance,
      nodeId,
      target.current?.clientWidth ?? 0,
      prefersReducedMotion() ? 0 : 400,
    );
  }, [nodeId, flow, target]);
  return null;
}

/**
 * The look of one option in the toolbar's segmented controls; 44 px tall on phones (touch target).
 */
const SEGMENT =
  "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:min-h-11 max-sm:px-4";

/** What each failed context request means for the user. */
const EXPORT_ERRORS: Record<number, string> = {
  401: "Your session has expired. Sign in again, then retry.",
  404: "This trace no longer exists or isn't yours.",
  400: "The selection is not part of this trace. Clear it and try again.",
};

/**
 * The interactive trace explorer (plan Task 10): a React Flow graph and a timeline of one
 * trace, a side panel for the inspected span, and the AI context export.
 *
 * - Graph: Task 9's `toFlow` lays it out. "Focus failing path" (on by default when something
 *   failed) shows only the root→failure chain. Double-click a node to collapse its children;
 *   big traces start with their successful branches collapsed (`defaultCollapsed`).
 * - Inspecting vs exporting are separate: a click shows a span's details in the side panel
 *   (the root cause is shown first) and never changes the export. Shift-click picks spans for
 *   a custom export; the Copy button then names what it copies ("Copy 2 spans for AI"). The
 *   graph and the timeline share both.
 * - Export: "Copy … for AI" and "Download JSON" both fetch the authenticated context
 *   endpoint (`contextUrl`) with the picked spans (none: the server's default) and use its
 *   JSON unchanged. The
 *   browser never builds the export itself: one server builder means one place enforcing
 *   ownership, sanitizing and source-link rules. A failed request shows an error and copies
 *   nothing, so stale context is never handed to an agent.
 *
 * @param spans all spans of one trace the server has already authorized
 * @param sourceLinks span id → GitHub URL, built and validated on the server
 * @param contextUrl this trace's `/api/projects/:projectId/traces/:traceId/context` URL
 * @param autoplay the landing page: replay the walk-through on a loop, stopping (for good) at the
 *   first interaction or the Stop button; never under reduced motion (WCAG 2.2.2)
 * @param demo the public `/demo` sample: no export (there is no stored trace to export and no
 *   session), just a sign-up link in its place. `contextUrl` is unused.
 */
export function TraceExplorer({
  spans,
  sourceLinks,
  contextUrl,
  demo = false,
  autoplay = false,
}: {
  spans: StoredSpan[];
  sourceLinks: Record<string, string>;
  contextUrl: string;
  demo?: boolean;
  /** Plays the walk-through on a loop until the visitor interacts (the landing page). */
  autoplay?: boolean;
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
  // The span shown in the side panel (the root cause until you click another) and the spans
  // shift-clicked into a custom export. Separate, so reading a span never shrinks the export.
  const [inspected, setInspected] = useState<string | null>(failureSpanId ?? null);
  const [picked, setPicked] = useState<string[]>([]);
  const [tab, setTab] = useState<"graph" | "timeline">("graph");
  // Walk-through (only offered when something failed): which step is shown, and whether Replay
  // is stepping through on its own.
  const steps = useMemo(() => explainSteps(spans), [spans]);
  // The landing page tells the story (`autoplay`): it opens in Walk through from the first frame,
  // so the page doesn't visibly switch modes after load.
  const story = demo && autoplay;
  const [mode, setMode] = useState<"explore" | "walk">(
    story && steps.length > 0 ? "walk" : "explore",
  );
  // Phone width, on the landing page: the graph keeps a readable zoom and pans to each step
  // (instead of shrinking to fit), with the step's caption and Replay/Stop right above it.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!story) return;
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [story]);
  const fit = story && !narrow ? LANDING_FIT_VIEW : FIT_VIEW;
  // Set by any interaction, so a click in the first moments after load isn't overridden when the
  // landing page's autoplay starts.
  const interacted = useRef(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  // `autoplay` (the landing page): Replay loops until the visitor interacts or presses Stop.
  const [looping, setLooping] = useState(false);
  const [exportState, setExportState] = useState<ExportState>({ status: "idle" });
  const [helpOpen, setHelpOpen] = useState(false);
  // The first draw (`propagation`): the request goes down, the failure comes back up. The landing
  // page tells it at the "hero" pace (1.6 s); the dashboard at twice that, and only the first time
  // a trace is opened in this browser session, so opening trace after trace never waits on it.
  const drawPlan = useMemo(
    () =>
      propagation(
        spanDepths(spans),
        failurePath(spans).map((s) => s.id),
        story ? "hero" : "dashboard",
      ),
    [spans, story],
  );
  const [drawIn, setDrawIn] = useState(true);
  useEffect(() => {
    const key = `devlens:drawn:${spans[0]?.traceId ?? ""}`;
    let seen = false;
    if (!story) {
      try {
        seen = sessionStorage.getItem(key) === "1";
        sessionStorage.setItem(key, "1");
      } catch {
        // Storage blocked (private mode, settings): just play it.
      }
    }
    const timer = setTimeout(() => setDrawIn(false), seen ? 0 : drawPlan.totalMs + AFTER_DRAW_MS);
    return () => clearTimeout(timer);
    // Once per explorer: later changes (collapsing, focus) never replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const canvasRef = useRef<HTMLElement>(null);
  // The React Flow instance, so arrow-key navigation can pan the graph from outside <ReactFlow>.
  const flowRef = useRef<ReactFlowInstance | null>(null);

  // Replay: one timer per step. The cleanup clears it whenever the step changes, Replay stops,
  // the mode changes or the explorer unmounts, so a timer can never fire on stale state. When
  // looping, it rests on the root cause a little longer, then starts again from step 1.
  useEffect(() => {
    if (!playing) return;
    const next = nextReplayStep(stepIndex, steps.length, looping);
    if (!next) return;
    const timer = setTimeout(
      () => {
        setStepIndex(next.index);
        setPlaying(next.playing);
      },
      stepIndex === steps.length - 1 ? REPLAY_HOLD_MS : REPLAY_STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, looping, stepIndex, steps.length]);

  // Phones: a horizontal graph shows little at a readable size, so trace pages open on the
  // Timeline (a vertical list); the graph is one tap away. Not on the landing page's story.
  useEffect(() => {
    if (autoplay || !window.matchMedia("(max-width: 639px)").matches) return;
    const timer = setTimeout(() => setTab("timeline"), 0);
    return () => clearTimeout(timer);
  }, [autoplay]);

  // The landing page's self-playing story: starts shortly after load (so the server-rendered page
  // and the first client render agree), never under reduced motion, and loops until interrupted.
  useEffect(() => {
    if (!autoplay || !replayAutoplays(steps.length, prefersReducedMotion())) return;
    // Starts once the first draw is over, so the two never compete for the eye.
    const timer = setTimeout(() => {
      if (interacted.current) return;
      setMode("walk");
      setStepIndex(0);
      setLooping(true);
      setPlaying(true);
    }, drawPlan.totalMs + AFTER_DRAW_MS);
    return () => clearTimeout(timer);
  }, [autoplay, steps.length, drawPlan.totalMs]);

  /**
   * Stops Replay, including the landing page's loop: any interaction hands control to the visitor.
   */
  function stopReplay() {
    interacted.current = true;
    setPlaying(false);
    setLooping(false);
  }

  function showMode(next: "explore" | "walk") {
    setMode(next);
    stopReplay();
    // The walk-through follows along in whichever view is open: graph cards or timeline rows.
  }

  /** Jumps to a step by hand, which also stops Replay. */
  function goToStep(i: number) {
    stopReplay();
    setStepIndex(Math.max(0, Math.min(steps.length - 1, i)));
  }

  /** Replay: start the walk-through from step 1; autoplay unless reduced motion is on. */
  function replay() {
    if (playing) return stopReplay();
    interacted.current = true;
    setMode("walk");
    setStepIndex(0);
    setPlaying(replayAutoplays(steps.length, prefersReducedMotion()));
  }

  const walk = useMemo(
    () =>
      mode === "walk" && steps.length > 0
        ? {
            currentId: steps[stepIndex].spanId,
            stepOf: new Map(steps.map((st, i) => [st.spanId, i + 1])),
          }
        : null,
    [mode, steps, stepIndex],
  );

  const pickedSet = useMemo(() => new Set(picked), [picked]);
  // The evidence line under each walk-through step: kind, duration, status or error code,
  // file:line.
  const stepFacts = useMemo(
    () =>
      Object.fromEntries(
        spans.map((s) => {
          const chip = statusChip(s);
          const where = s.source && `${s.source.file.split("/").pop()}:${s.source.line}`;
          return [
            s.id,
            [KIND_STYLE[s.kind].label, formatDuration(s.durationMs), chip, where]
              .filter(Boolean)
              .join(" · "),
          ];
        }),
      ),
    [spans],
  );
  // What the timeline highlights: the inspected span and the picked ones.
  const highlighted = useMemo(
    () => new Set(inspected ? [...picked, inspected] : picked),
    [picked, inspected],
  );

  /** Click: inspect the span. Shift-click: also add it to (or remove it from) the custom export. */
  function select(id: string, additive: boolean) {
    // In Walk-through mode a click on a step's node jumps to that step instead.
    if (walk) {
      const step = walk.stepOf.get(id);
      if (step !== undefined) goToStep(step - 1);
      return;
    }
    setInspected(id);
    if (!additive) return;
    setPicked((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    );
    setExportState({ status: "idle" }); // a new pick means a different export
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

  const flow = useMemo(
    () => toFlow(spans, { collapsed, focusFailure }),
    [spans, collapsed, focusFailure],
  );
  const spanNodes: SpanFlowNode[] = useMemo(
    () => flow.nodes.map((n) => ({ ...n, type: "span" as const, selected: n.id === inspected })),
    [flow.nodes, inspected],
  );
  // Lane bands span every column in use (a column can hold one node per lane).
  const nodes: Node[] = useMemo(
    () => [...laneBands(Math.max(0, ...spanNodes.map((n) => n.data.column)) + 1), ...spanNodes],
    [spanNodes],
  );
  const spanById = useMemo(() => new Map(spans.map((s) => [s.id, s])), [spans]);

  /**
   * Arrow keys on a node: move focus to the neighbouring node in the lane layout and pan so it
   * is in view (`showNode`). The pan is ours (instantly, at the current zoom) because the browser's
   * own scroll-into-view can't move a React Flow viewport, and the node could end up off-screen.
   */
  function move(fromId: string, key: ArrowKey) {
    const to = neighbour(flow.nodes, fromId, key);
    if (!to) return;
    const node = flow.nodes.find((n) => n.id === to)!;
    if (flowRef.current) showNode(flowRef.current, node.id, canvasRef.current?.clientWidth ?? 0);
    focusSpanNode(to);
  }
  const onPath = useMemo(
    () => new Set(flow.nodes.filter((n) => n.data.onFailurePath).map((n) => n.id)),
    [flow.nodes],
  );
  const draw = drawIn ? drawPlan : null;
  const edges: Edge[] = useMemo(
    () => styleEdges(flow.edges, spanById, onPath, draw),
    [flow.edges, onPath, draw, spanById],
  );

  // A pick without the failing span exports little; the status line says so.
  const missingFailure =
    picked.length > 0 && failureSpanId && !pickedSet.has(failureSpanId)
      ? spans.find((s) => s.id === failureSpanId)
      : undefined;
  const inspectedSpans = useMemo(() => spans.filter((s) => s.id === inspected), [spans, inspected]);
  // The Copy button says what it copies, so the export is never a surprise.
  const copyLabel =
    picked.length > 0
      ? `Copy ${picked.length} span${picked.length === 1 ? "" : "s"} for AI`
      : hasError
        ? "Copy failing path for AI"
        : "Copy trace for AI";

  /**
   * Fetches the context for the current selection, as JSON or as the Markdown prompt
   * (the same JSON wrapped by the server), or reports why it couldn't.
   */
  async function fetchContext(format: "json" | "markdown"): Promise<string | null> {
    // Nothing picked → no `spans` parameter → the server's default (failure path, else all).
    const query = new URLSearchParams(format === "markdown" ? { format } : {});
    if (picked.length > 0) query.set("spans", picked.join(","));
    const url = query.size > 0 ? `${contextUrl}?${query}` : contextUrl;
    setExportState({ status: "pending" });
    try {
      const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) {
        setExportState({
          status: "error",
          message: EXPORT_ERRORS[res.status] ?? `Export failed (HTTP ${res.status}).`,
        });
        return null;
      }
      return await res.text(); // used unchanged: no client-side editing of the export
    } catch {
      setExportState({
        status: "error",
        message: "Couldn't reach the dashboard. Check your connection and retry.",
      });
      return null;
    }
  }

  async function copyContext() {
    const prompt = await fetchContext("markdown");
    if (prompt === null) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setExportState({
        status: "done",
        message: "Context copied as a prompt. Paste it into your AI coding agent.",
      });
    } catch {
      setExportState({
        status: "error",
        message: "The browser blocked clipboard access. Use Download JSON instead.",
      });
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

  // Keyboard shortcuts (lib/shortcuts.ts): J/K step, W walk-through, C copy, ? help. The latest
  // handler is kept in a ref so the listener is added once and never sees stale state.
  const onShortcut = useRef<(action: ReturnType<typeof shortcutAction>) => void>(() => {});
  useEffect(() => {
    onShortcut.current = (action) => {
      if (action === "help") return setHelpOpen((open) => !open);
      if (action === "copy") return void (!demo && !pending && copyContext());
      if (steps.length === 0) return; // nothing failed: no walk-through to step through
      if (action === "walk") return showMode(mode === "walk" ? "explore" : "walk");
      if (mode !== "walk") return showMode("walk"); // J or K starts the walk-through at step 1
      goToStep(stepIndex + (action === "next" ? 1 : -1));
    };
  });
  // WCAG 2.1.4: the single-key shortcuts can be switched off in the guide (remembered in this
  // browser), and only act where they belong (shortcutInScope). The saved choice is read in the
  // initializer: the switch only renders once the guide is opened (it starts closed), so the
  // server's render and the first client render can't disagree about it.
  const rootRef = useRef<HTMLDivElement>(null);
  const [shortcutsOn, setShortcutsOn] = useState(readShortcutsPref);
  const shortcutsOnRef = useRef(shortcutsOn); // read by the keydown listener, which is added once
  function toggleShortcuts(on: boolean) {
    shortcutsOnRef.current = on;
    setShortcutsOn(on);
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, on ? "on" : "off");
    } catch {
      // not remembered; still applies until the page is left
    }
  }
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const editable =
        !!target &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      const action = shortcutAction({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        editable,
      });
      if (!action) return;
      const focus =
        target && rootRef.current?.contains(target)
          ? "inside"
          : !target || target === document.body || target === document.documentElement
            ? "page"
            : "elsewhere";
      // The landing page's explorer (autoplay) is one section of a longer page: keys only inside
      // it.
      if (!shortcutInScope({ focus, pageWide: !autoplay, enabled: shortcutsOnRef.current })) return;
      e.preventDefault();
      onShortcut.current(action);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [autoplay]);

  return (
    <div ref={rootRef} className="grid gap-4">
      {/* Row 1: the job to be done. Copy is the one filled button on the page; Download is quieter. */}
      {demo && autoplay ? null : demo ? (
        // On /demo, a reminder of what an account adds. The landing page has its own calls to
        // action.
        <p className="min-h-5 text-sm text-muted-foreground">
          <Link href="/signup" className="font-medium text-foreground underline underline-offset-4">
            Sign up
          </Link>{" "}
          to export a failure like this for your AI agent.
        </p>
      ) : (
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" onClick={copyContext} disabled={pending} className="max-sm:h-11">
              <Copy aria-hidden /> {copyLabel}
            </Button>
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={downloadContext}
              disabled={pending}
              className="px-0 max-sm:h-11"
            >
              <Download aria-hidden /> Download JSON
            </Button>
          </div>
          <div className="flex min-h-5 flex-wrap items-baseline gap-x-3 gap-y-1">
            <p
              role="status"
              aria-live="polite"
              className={cn(
                "min-h-5 text-sm",
                exportState.status === "error" ? "text-status-error" : "text-muted-foreground",
              )}
            >
              {exportState.status === "pending"
                ? "Preparing context…"
                : (exportState.message ??
                  (picked.length > 0 ? (
                    `Export will include the ${picked.length} span${picked.length === 1 ? "" : "s"} you picked.` +
                    (missingFailure
                      ? ` It leaves out the failing span (${missingFailure.name}).`
                      : "")
                  ) : (
                    <>
                      {hasError
                        ? "Export will include the failing path."
                        : "Export will include every span."}
                      {/* Shift-click needs a keyboard, so the hint is left out on touch screens. */}
                      <span className="pointer-coarse:hidden">
                        {" "}
                        Shift-click spans to export only those.
                      </span>
                    </>
                  )))}
            </p>
            {/* Undo a custom pick in one step. */}
            {picked.length > 0 && exportState.status !== "pending" && (
              <button
                type="button"
                onClick={() => {
                  setPicked([]);
                  setExportState({ status: "idle" });
                }}
                className="text-sm font-medium underline underline-offset-4"
              >
                {hasError ? "Export the failing path instead" : "Export every span instead"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Row 2: how to look at it. Replay lives in the walk-through panel, the focus toggle on the canvas. */}
      {/* On the landing page the story needs none of this row: the guide button sits on the canvas instead. */}
      {!story && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {!story && (
            <div
              role="tablist"
              aria-label="Trace view"
              className="inline-flex rounded-lg border p-0.5"
            >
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
                    SEGMENT,
                    tab === t ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {t === "graph" ? "Graph" : "Timeline"}
                </button>
              ))}
            </div>
          )}

          {steps.length > 0 && !story && (
            <div
              role="radiogroup"
              aria-label="Mode"
              className="inline-flex rounded-lg border p-0.5"
            >
              {(["explore", "walk"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => showMode(m)}
                  className={cn(
                    SEGMENT,
                    mode === m ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {m === "explore" ? "Explore" : "Walk through"}
                </button>
              ))}
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={helpOpen}
            aria-controls="graph-guide"
            onClick={() => setHelpOpen((open) => !open)}
            className="sm:ml-auto max-sm:h-11"
          >
            <CircleHelp aria-hidden /> How to read this
          </Button>
        </div>
      )}

      {helpOpen && (
        <GraphGuide demo={demo} shortcutsOn={shortcutsOn} onShortcutsChange={toggleShortcuts} />
      )}

      {/* Phones, landing page: the current step and Replay/Stop right above the graph, seen together. */}
      {story && walk && (
        <div className="flex items-center justify-between gap-3 sm:hidden">
          <p className="min-w-0 text-sm">
            <span className="text-muted-foreground tabular-nums">
              Step {stepIndex + 1} of {steps.length}:{" "}
            </span>
            <span className="font-medium [overflow-wrap:anywhere]">{steps[stepIndex].title}</span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={replay}
            className="shrink-0 pointer-coarse:h-11"
            aria-label={playing ? "Stop replay" : "Replay"}
          >
            {playing ? "Stop" : "Replay"}
          </Button>
        </div>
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
              // 28rem: the three lanes at the minimum zoom, with room around them. The landing page
              // on a phone: just the lanes (408 px at three-quarter size), no empty grid above
              // them.
              className={cn(
                "relative overflow-hidden rounded-lg border [color-scheme:light_dark]",
                story && narrow ? "h-[20rem]" : "h-[28rem]",
              )}
            >
              {/* On the canvas, beside what it changes: only for a failed trace. */}
              {story && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={helpOpen}
                  aria-controls="graph-guide"
                  onClick={() => setHelpOpen((open) => !open)}
                  // Icon-only on phones, where the canvas is narrow and the label would cover a
                  // card.
                  className="absolute top-2 right-2 z-10 bg-background/90 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
                >
                  <CircleHelp aria-hidden />{" "}
                  <span className="max-sm:sr-only">How to read this</span>
                </Button>
              )}
              {hasError && !story && (
                <label className="absolute bottom-2 left-14 z-10 flex items-center gap-2 rounded-md border bg-background/90 px-2.5 py-1 text-sm shadow-sm max-sm:min-h-11">
                  <input
                    type="checkbox"
                    checked={focusFailure}
                    onChange={(e) => setFocusFailure(e.target.checked)}
                    className="size-4 accent-current"
                  />
                  Focus failing path
                </label>
              )}
              <SpanNodeActions.Provider
                value={{
                  failureSpanId,
                  select,
                  toggleCollapse,
                  move,
                  draw,
                  walk,
                  picked: pickedSet,
                }}
              >
                <ReactFlow
                  // Remount when focus changes so the view re-fits the new set of nodes.
                  key={String(focusFailure)}
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  fitView
                  fitViewOptions={fit}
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
                  // The attribution badge is allowed off for this non-commercial project (MIT
                  // licence).
                  proOptions={{ hideAttribution: true }}
                  onInit={(instance) => {
                    flowRef.current = instance;
                  }}
                >
                  <RefitOnResize target={canvasRef} focusId={failureSpanId} fit={fit} />
                  {walk && <FollowStep nodeId={walk.currentId} target={canvasRef} />}
                  <Background />
                  {!story && <Controls showInteractive={false} />}
                  {flow.nodes.length >= 12 && (
                    <MiniMap
                      // Hidden on phones, where it would cover most of the graph. Top right,
                      // because the failure usually ends bottom right (last column, Database lane)
                      // and browser spans come first, so the top-right corner is the emptiest.
                      position="top-right"
                      // Small: the lane canvas is short, and a big minimap would hide nodes.
                      style={{ width: 120, height: 80 }}
                      className="hidden md:block"
                      pannable
                      zoomable
                      ariaLabel="Trace overview"
                      // Lanes drawn faintly, so a long trace still shows its shape (spans alone are
                      // specks at this scale); spans in the text colour, failed ones red.
                      nodeColor={(n) =>
                        n.type !== "span"
                          ? "color-mix(in oklch, var(--muted-foreground) 22%, transparent)"
                          : (n as SpanFlowNode).data.span.status === "error"
                            ? "var(--status-error)"
                            : "var(--foreground)"
                      }
                      maskColor="color-mix(in oklch, var(--background) 55%, transparent)"
                    />
                  )}
                </ReactFlow>
              </SpanNodeActions.Provider>
            </section>
          ) : (
            <section
              id="panel-timeline"
              role="tabpanel"
              aria-labelledby="tab-timeline"
              className="rounded-lg border p-2"
            >
              <TraceWaterfall
                spans={spans}
                // In the walk-through, the row for the current step is the highlighted one.
                selected={walk?.currentId ? new Set([walk.currentId]) : highlighted}
                onSelect={select}
                walk={walk}
              />
            </section>
          )}
        </div>

        {walk ? (
          <WalkThrough
            facts={stepFacts}
            steps={steps}
            index={stepIndex}
            onIndex={goToStep}
            replay={{ playing, onToggle: replay }}
            sourceLinks={sourceLinks}
            // The story ends on what to do next: hand it to your agent (or, in the demo, sign up
            // to).
            endAction={
              demo ? (
                <Link href="/signup" className={buttonVariants({ size: "sm" })}>
                  Use it on your project
                </Link>
              ) : (
                <Button type="button" size="sm" onClick={copyContext} disabled={pending}>
                  <Copy aria-hidden /> {copyLabel}
                </Button>
              )
            }
          />
        ) : (
          <SpanInspector
            spans={inspectedSpans}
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

/**
 * "How to read this": what each mark in the graph means, and the keyboard shortcuts. Opened from
 * the toolbar or with "?". Plain text and the same chips the graph uses, so it reads as a legend.
 */
function GraphGuide({
  demo,
  shortcutsOn,
  onShortcutsChange,
}: {
  demo: boolean;
  shortcutsOn: boolean;
  onShortcutsChange: (on: boolean) => void;
}) {
  // [the sample as drawn (hidden from screen readers), its name in words, what it means]
  const marks: Array<[React.ReactNode, string, string]> = [
    [
      <span
        key="l"
        className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
      >
        Server
      </span>,
      "Lane label",
      "Lanes (Browser, Server, Database): where each step ran.",
    ],
    [
      <span
        key="r"
        className="rounded-md bg-foreground px-2 py-0.5 text-xs font-semibold text-background"
      >
        Root cause
      </span>,
      "Filled card",
      "The one filled card: the deepest step that failed, where to start looking.",
    ],
    [
      <span key="p" className="block h-0 w-10 border-t-2 border-dashed border-status-error" />,
      "Red dashed line",
      "The failing path, from the click to the root cause.",
    ],
    [
      <span
        key="c"
        className="rounded-md bg-status-error/15 px-1.5 py-0.5 font-mono text-xs text-status-error"
      >
        P2002
      </span>,
      "Red code chip",
      "The HTTP status or database error code a step failed with.",
    ],
    [
      <span key="o" className="rounded-md border border-dashed px-2 py-0.5 text-xs">
        card
      </span>,
      "Dashed card border",
      "Dashed border: this step's parent never arrived.",
    ],
    [
      <span key="h" className="rounded-full border px-1.5 text-xs font-medium">
        +3
      </span>,
      "Plus-number badge",
      "Hidden steps: double-click the card (or use the side panel) to show them.",
    ],
    [
      <span key="e" className="rounded-full border border-foreground px-1.5 text-xs font-medium">
        Export
      </span>,
      "Export mark",
      "Picked with Shift-click for a custom export.",
    ],
  ].filter(
    ([, name]) => !demo || (name !== "Export mark" && name !== "Plus-number badge"),
  ) as Array<[React.ReactNode, string, string]>;
  // (The demo has no export, and its five steps never hide any.)
  const shortcuts = demo ? SHORTCUTS.filter((s) => !s.does.startsWith("Copy")) : SHORTCUTS;
  return (
    <section
      id="graph-guide"
      aria-label="How to read this graph"
      className="grid gap-6 rounded-lg border p-4 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
    >
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5">
        {marks.map(([mark, name, meaning], i) => (
          <div key={i} className="contents">
            <dt className="flex">
              <span aria-hidden className="flex">
                {mark}
              </span>
              <span className="sr-only">{name}</span>
            </dt>
            <dd className="text-muted-foreground">{meaning}</dd>
          </div>
        ))}
      </dl>
      <div className="grid content-start gap-2">
        <h2 className="font-semibold">Keyboard</h2>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={shortcutsOn}
            onChange={(e) => onShortcutsChange(e.target.checked)}
            className="size-4 accent-foreground"
          />
          Single-key shortcuts
        </label>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
          {shortcuts.map((s) => (
            <div key={s.key} className="contents">
              <dt>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {s.key}
                </kbd>
              </dt>
              <dd className="text-muted-foreground">{s.does}</dd>
            </div>
          ))}
          <dt>
            <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">← ↑ → ↓</kbd>
          </dt>
          <dd className="text-muted-foreground">Move between cards</dd>
        </dl>
        <Link
          href="/docs/reading-a-trace"
          className="text-sm font-medium underline underline-offset-4"
        >
          Read the full guide
        </Link>
      </div>
    </section>
  );
}
