"use client";

import { useState } from "react";
import { CodeBlock } from "@/components/code-block";
import { CopyButton } from "@/components/copy-button";
import { StackLogo } from "@/components/stack-logos";
import {
  agentSetupPromptFor,
  BACKENDS,
  connectSteps,
  type BackendId,
  type ConnectKeys,
} from "@/lib/connect-backends";
import { cn } from "cn";

/**
 * "Connect a backend": choose your stack, get the exact install line, environment variables and
 * run command for it, with this dashboard's address and the project's keys filled in.
 *
 * Next.js uses the DevLens SDKs; every other stack uses its language's official OpenTelemetry
 * tooling, and most of them need no code changes (Go and Ruby need a few lines). The secret key
 * is filled in only when it is known (right after creating the project); otherwise a placeholder
 * says where it goes.
 *
 * "Set up with your agent" copies the same steps as a prompt (`agentSetupPromptFor`), so a coding
 * agent can make the changes; the secret key stays out of it.
 *
 * The choice is a real radio group (visually a grid of logos), so arrow keys move between stacks
 * and screen readers announce "Python, radio button, 2 of 8".
 */
export function ConnectBackend({
  keys,
  initial = "nextjs",
}: {
  keys: ConnectKeys;
  initial?: BackendId;
}) {
  const [backend, setBackend] = useState<BackendId>(initial);
  const chosen = BACKENDS.find((b) => b.id === backend)!;
  const steps = connectSteps(backend, keys);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">What is your backend written in?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BACKENDS.map((b) => (
            <label
              key={b.id}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring",
                backend === b.id ? "border-foreground bg-muted font-medium" : "hover:bg-muted/50",
              )}
            >
              <input
                type="radio"
                name="backend"
                value={b.id}
                checked={backend === b.id}
                onChange={() => setBackend(b.id)}
                className="sr-only"
              />
              <StackLogo slug={b.logo} className="size-4 shrink-0" />
              {b.label}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="text-sm text-muted-foreground">
        {backend === "nextjs"
          ? "Uses the DevLens SDKs."
          : chosen.zeroCode
            ? "No code changes: OpenTelemetry instruments your app when it starts."
            : "Uses OpenTelemetry, with a few lines of setup code."}
        {steps.note && ` ${steps.note}`}
      </p>

      {/* The same steps as a request for an AI coding agent. The secret key is never in it: see agentSetupPromptFor. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <CopyButton
          value={agentSetupPromptFor(backend, keys)}
          label={`Set up with your agent: copy a setup prompt for ${chosen.label}`}
          short="Set up with your agent"
        />
        <p className="text-sm text-muted-foreground">
          Copies these steps as a prompt for Claude Code, Cursor or any coding agent. Your secret
          key isn&apos;t included.
        </p>
      </div>

      <ol className="grid min-w-0 grid-cols-1 gap-5">
        <li className="grid min-w-0 gap-2">
          <h3 className="text-sm font-semibold">1. Install</h3>
          <CodeBlock code={steps.install} label={`Install (${chosen.label})`} />
        </li>
        <li className="grid min-w-0 gap-2">
          <h3 className="text-sm font-semibold">2. Set the environment</h3>
          <CodeBlock code={steps.env} label={`Environment (${chosen.label})`} />
        </li>
        <li className="grid min-w-0 gap-2">
          <h3 className="text-sm font-semibold">
            {backend === "nextjs" || !chosen.zeroCode
              ? "3. Add the setup code"
              : "3. Start your app"}
          </h3>
          {steps.files ? (
            // One block per file, each with its own Copy, so nothing gets pasted into the wrong
            // file.
            <ul className="grid min-w-0 gap-4">
              {steps.files.map((f) => (
                <li key={f.path} className="grid min-w-0 gap-1.5">
                  <p className="text-sm text-muted-foreground">{f.note}</p>
                  <CodeBlock code={f.code} label={f.path} />
                </li>
              ))}
            </ul>
          ) : (
            <CodeBlock
              code={steps.run}
              label={!chosen.zeroCode ? `Setup code (${chosen.label})` : `Start (${chosen.label})`}
            />
          )}
        </li>
        {steps.browser && (
          <li className="grid min-w-0 gap-2">
            <h3 className="text-sm font-semibold">4. Record the browser (recommended)</h3>
            <p className="text-sm text-muted-foreground">
              So the click that started a request joins its trace. Works with any frontend; add your
              site to the project&apos;s allowed origins.
            </p>
            <CodeBlock code={steps.browser.install} label="Install (browser)" />
            <CodeBlock code={steps.browser.code} label="Browser setup" />
          </li>
        )}
      </ol>
    </div>
  );
}
