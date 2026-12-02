"use client";

import { Bot, Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * "Ask your agent" in the landing hero: copies a setup request (`agentSetupPrompt`) to paste
 * into an AI coding agent, which then reads the DevLens guides and does the setup in your repo.
 */
export function AskAgent({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  return (
    <Button type="button" variant="ghost" size="lg" onClick={copy} aria-label={copied ? "Ask your agent: setup prompt copied" : "Ask your agent: copy a setup prompt for your AI coding agent"}>
      {copied ? <Check aria-hidden /> : <Bot aria-hidden />}
      <span aria-live="polite">{copied ? "Prompt copied: paste it to your agent" : "Ask your agent"}</span>
    </Button>
  );
}
