"use client";

import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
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
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Whether Replay should step on by itself: only when there is a next step (a one-step path has
 * nowhere to go, and autoplay would leave the button stuck on "Stop") and the user hasn't asked
 * for reduced motion.
 */
export function replayAutoplays(stepCount: number, reducedMotion: boolean): boolean {
  return stepCount > 1 && !reducedMotion;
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
}: {
  steps: Step[];
  index: number;
  onIndex: (i: number) => void;
  sourceLinks: Record<string, string>;
}) {
  const step = steps[index];
  const link = sourceLinks[step.spanId];
  return (
    <aside data-testid="walk-through" aria-label="Walk-through" className="grid content-start gap-4 rounded-lg border p-4 text-sm">
      <div aria-live="polite" className="grid gap-2">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
          Step {index + 1} of {steps.length}
        </p>
        <h2 className="break-words text-base font-semibold">{step.title}</h2>
        <p className={cn("leading-relaxed", step.rootCause && "text-status-error")}>{step.text}</p>
        {step.rootCause && step.source && (
          <p className="font-mono text-xs">
            {link ? (
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
                {step.source.file}:{step.source.line} <ExternalLink aria-hidden className="size-3" />
              </a>
            ) : (
              `${step.source.file}:${step.source.line}`
            )}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="Previous step">
          <ChevronLeft aria-hidden />
        </Button>
        <div className="flex flex-1 flex-wrap justify-center gap-1.5">
          {steps.map((s, i) => (
            <button
              key={s.spanId}
              type="button"
              aria-label={`Step ${i + 1}`}
              aria-current={i === index ? "step" : undefined}
              onClick={() => onIndex(i)}
              // A 24px hit area around a 10px dot, so it is easy to tap.
              className="group grid size-6 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span
                className={cn(
                  "size-2.5 rounded-full",
                  i === index ? "bg-foreground" : "bg-muted-foreground/40 group-hover:bg-muted-foreground",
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
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </aside>
  );
}
