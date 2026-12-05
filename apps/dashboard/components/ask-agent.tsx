"use client";

import { Bot, Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * "Ask your agent" under the landing hero's buttons: copies a setup request (`agentSetupPrompt`)
 * to paste into an AI coding agent, which then reads the DevLens guides and does the setup in
 * your repository. Hidden on phones, where nobody runs a coding agent.
 */
export function AskAgent({ prompt }: { prompt: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 3000);
  }
  return (
    <p className="hidden flex-wrap items-center gap-x-1 text-sm text-muted-foreground sm:flex">
      Using an AI coding agent?
      <Button
        type="button"
        variant="link"
        size="sm"
        onClick={copy}
        className="h-auto px-1 py-1 font-medium text-foreground"
        aria-label="Ask your agent: copy a setup prompt for your AI coding agent"
      >
        {state === "copied" ? <Check aria-hidden /> : <Bot aria-hidden />}
        Ask your agent
      </Button>
      <span aria-live="polite">
        {state === "copied"
          ? "Prompt copied: paste it into your agent."
          : state === "failed"
            ? "Couldn't copy: your browser blocked the clipboard."
            : "Copies a setup prompt."}
      </span>
    </p>
  );
}
