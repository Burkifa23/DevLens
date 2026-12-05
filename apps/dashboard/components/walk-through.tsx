"use client";

import { ChevronLeft, ChevronRight, ExternalLink, Play, Square } from "lucide-react";
import { PathText } from "@/components/path-text";
import { Button } from "@/components/ui/button";
import type { Step } from "@/lib/explain";
import { cn } from "cn";

/** How long Replay stays on each step before moving to the next, in milliseconds. */
export const REPLAY_STEP_MS = 1600;

/**
 * True when the user asked the OS for reduced motion. Replay checks it before autoplaying,
 * because the global CSS rule only stops CSS animations, not timers started from JavaScript.
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Whether Replay should step on by itself: only when there is a next step (a one-step path has
 * nowhere to go, and autoplay would leave the button stuck on "Stop") and the user hasn't asked
 * for reduced motion.
 */
export function replayAutoplays(stepCount: number, reducedMotion: boolean): boolean {
  return stepCount > 1 && !reducedMotion;
}

/** How long a looping replay rests on the root cause before starting again from step 1. */
export const REPLAY_HOLD_MS = 4000;

/**
 * What Replay does after showing step `index` of `count`: move to the next step (still playing,
 * unless that is the root cause and it isn't looping), go back to step 1 when looping, or nothing
 * (null) when it is already at the end, or the path has a single step.
 */
export function nextReplayStep(
  index: number,
  count: number,
  loop: boolean,
): { index: number; playing: boolean } | null {
  if (count < 2) return null;
  const last = count - 1;
  if (index >= last) return loop ? { index: 0, playing: true } : null;
  return { index: index + 1, playing: loop || index + 1 < last };
}

/**
 * The Walk-through panel (it replaces the inspector in that mode): "Step N of M", the span's
 * name, the plain-language sentence from `explainSteps`, Prev / Next and one dot per step.
 * The last step, the root cause, also shows the recorded `file:line`, linked to GitHub when the
 * server built a link for it. The text is announced to screen readers as it changes.
 *
 * It holds no state: the explorer owns `index` (so the graph can highlight the same step) and
 * stops Replay whenever the user steps by hand.
 */
export function WalkThrough({
  steps,
  index,
  onIndex,
  sourceLinks,
  endAction,
  replay,
  facts,
}: {
  steps: Step[];
  index: number;
  onIndex: (i: number) => void;
  sourceLinks: Record<string, string>;
  /** Shown under the root cause on the last step: the next thing to do with this finding. */
  endAction?: React.ReactNode;
  /** Replay (plays the steps by itself) or Stop while it plays: owned by the explorer. */
  replay?: { playing: boolean; onToggle: () => void };
  /**
   * Span id → a line of recorded evidence for that step ("Database · 113 ms · P2002 ·
   * registration.ts:14").
   */
  facts?: Record<string, string>;
}) {
  const step = steps[index];
  const link = sourceLinks[step.spanId];
  return (
    <aside
      data-testid="walk-through"
      aria-label="Walk-through"
      className="grid content-start gap-4 rounded-lg border p-4 text-sm"
    >
      {/* Announced when stepped by hand, but not while it plays by itself: the landing page loops
          forever, and a screen reader would otherwise be interrupted every few seconds. */}
      <div aria-live={replay?.playing ? "off" : "polite"} className="grid gap-2">
        <h2 className="flex flex-wrap items-center gap-2 break-words text-lg font-semibold">
          {step.title}
          {step.rootCause && (
            <span className="rounded-full bg-status-error px-2 py-0.5 font-sans text-xs font-semibold text-white dark:text-background">
              Root cause
            </span>
          )}
        </h2>
        <p className="leading-relaxed">{step.text}</p>
        {facts?.[step.spanId] && (
          <p className="font-mono text-xs text-muted-foreground">{facts[step.spanId]}</p>
        )}
        {step.rootCause && step.source && (
          <p className="font-mono text-xs">
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline underline-offset-4"
              >
                <PathText path={`${step.source.file}:${step.source.line}`} />{" "}
                <ExternalLink aria-hidden className="size-3 shrink-0" />
                <span className="sr-only">(opens GitHub in a new tab)</span>
              </a>
            ) : (
              <PathText path={`${step.source.file}:${step.source.line}`} />
            )}
          </p>
        )}
        {step.rootCause && endAction && <div className="pt-1">{endAction}</div>}
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onIndex(index - 1)}
          disabled={index === 0}
          aria-label="Previous step"
          className="pointer-coarse:size-11"
        >
          <ChevronLeft aria-hidden />
        </Button>
        <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5 pointer-coarse:gap-0">
          {steps.map((s, i) => (
            <button
              key={s.spanId}
              type="button"
              aria-label={`Step ${i + 1}: ${s.title}`}
              title={s.title}
              aria-current={i === index ? "step" : undefined}
              onClick={() => onIndex(i)}
              // A 24px hit area around a 10px dot (44px on touch screens), so it is easy to tap.
              className="group grid size-6 pointer-coarse:size-11 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span
                className={cn(
                  "size-2.5 rounded-full",
                  i === index
                    ? "bg-foreground"
                    : "bg-muted-foreground/40 group-hover:bg-muted-foreground",
                )}
              />
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onIndex(index + 1)}
          disabled={index === steps.length - 1}
          aria-label="Next step"
          className="pointer-coarse:size-11"
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          Step {index + 1} of {steps.length}
        </p>
        {replay && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={replay.onToggle}
            aria-label={replay.playing ? "Stop replay" : "Replay"}
            className="max-sm:h-11"
          >
            {replay.playing ? <Square aria-hidden /> : <Play aria-hidden />}{" "}
            {replay.playing ? "Stop" : "Replay"}
          </Button>
        )}
      </div>
    </aside>
  );
}
