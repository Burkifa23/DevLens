"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { StackLogo } from "@/components/stack-logos";
import { Button } from "@/components/ui/button";
import {
  BACKENDS,
  FOLD_OVER,
  foldAt,
  landingSteps,
  type BackendId,
  type LandingStep,
} from "@/lib/connect-backends";
import { cn } from "cn";

/**
 * The landing page's "Connect your stack": pick a backend, see its real setup in three steps,
 * each with its own Copy (which always copies the whole step). The same steps as the dashboard's
 * Connect a backend picker, with placeholders where the project's keys go.
 *
 * The stacks are a real radio group (arrow keys move between them). Switching announces only
 * "Showing Python setup", not the whole panel. Long steps open folded, so the page reads as
 * "three short steps" before it reads as code.
 */
export function StackConnect({ origin }: { origin: string }) {
  const [backend, setBackend] = useState<BackendId>("nextjs");
  const chosen = BACKENDS.find((b) => b.id === backend)!;
  const steps = landingSteps(backend, origin);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <fieldset>
        <legend className="sr-only">Your backend</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {BACKENDS.map((b) => (
            <label
              key={b.id}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-lg border px-1 py-3 text-center text-xs transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                backend === b.id
                  ? "border-foreground bg-muted font-semibold ring-1 ring-foreground"
                  : "hover:border-foreground/40 hover:bg-muted/50",
              )}
            >
              <input
                type="radio"
                name="landing-backend"
                value={b.id}
                checked={backend === b.id}
                onChange={() => setBackend(b.id)}
                className="sr-only"
              />
              <StackLogo slug={b.logo} className="size-6 shrink-0" />
              <span>{b.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="sr-only" aria-live="polite">
        Showing {chosen.label} setup
      </p>

      <ol className="min-w-0 divide-y rounded-xl border">
        {steps.map((s, i) => (
          // Keyed by stack too, so a step folds again when the stack changes.
          <StepRow key={`${backend}-${s.label}`} step={s} number={i + 1} />
        ))}
      </ol>
    </div>
  );
}

/** One setup step: its name and Copy on top, the text below (folded when long). */
function StepRow({ step, number }: { step: LandingStep; number: number }) {
  const lines = step.code.split("\n");
  const long = lines.length > FOLD_OVER;
  const [open, setOpen] = useState(false);
  const shown = long && !open ? lines.slice(0, foldAt(lines)).join("\n") : step.code;
  return (
    <li className="grid min-w-0 gap-3 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">
          <span className="mr-2 text-muted-foreground tabular-nums">{number}</span>
          {step.label}
        </span>
        <CopyButton
          value={step.code}
          label={`Copy ${step.label}`}
          short="Copy"
          onFailed={() => setOpen(true)}
        />
      </div>
      {/* Lines scroll sideways rather than break mid-word; on phones the right edge fades to say so. */}
      <pre className="min-w-0 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] max-sm:pr-6">
        {shown}
      </pre>
      {long && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="justify-self-start px-0 pointer-coarse:h-11"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown aria-hidden className={cn("transition-transform", open && "rotate-180")} />
          {open ? "Show less" : `Show all ${lines.length} lines`}
        </Button>
      )}
    </li>
  );
}
