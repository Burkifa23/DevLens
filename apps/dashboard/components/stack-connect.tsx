"use client";

import { useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { StackLogo } from "@/components/stack-logos";
import { BACKENDS, landingSteps, type BackendId } from "@/lib/connect-backends";
import { cn } from "cn";

/**
 * The landing page's "Connect your stack": pick a backend, see its real setup in three steps,
 * each with its own Copy. The same steps as the dashboard's Connect a backend picker, with
 * placeholders where the project's keys go (those exist only after sign-up).
 *
 * The stacks are a real radio group, so arrow keys move between them and screen readers announce
 * "Python, radio button, 2 of 8".
 */
export function StackConnect({ origin }: { origin: string }) {
  const [backend, setBackend] = useState<BackendId>("nextjs");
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
                backend === b.id ? "border-foreground bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
            >
              <input type="radio" name="landing-backend" value={b.id} checked={backend === b.id} onChange={() => setBackend(b.id)} className="sr-only" />
              <StackLogo slug={b.logo} className="size-6 shrink-0" />
              <span>{b.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* One panel, a row per step: the name and Copy on the left, the text on the right. */}
      <ol className="min-w-0 divide-y rounded-xl border" aria-live="polite">
        {steps.map((s, i) => (
          <li key={s.label} className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6 sm:p-5">
            <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start sm:justify-start">
              <span className="text-sm font-medium">
                <span className="mr-2 text-muted-foreground tabular-nums">{i + 1}</span>
                {s.label}
              </span>
              <CopyButton value={s.code} label={`Copy ${s.label.toLowerCase()}`} short="Copy" />
            </div>
            <pre className="min-w-0 overflow-x-auto font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{s.code}</pre>
          </li>
        ))}
      </ol>
    </div>
  );
}
