"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Copies `value` to the clipboard and briefly confirms with a check mark. `label` is the full
 * name screen readers hear; `short`, when given, is the visible text instead (it must be the
 * start of `label`, so speech input can still say what it sees). When the browser blocks the
 * clipboard it says so, and `onFailed` lets the caller show the whole text for selecting.
 */
export function CopyButton({
  value,
  label = "Copy",
  short,
  onFailed,
}: {
  value: string;
  label?: string;
  short?: string;
  onFailed?: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      // Clipboard blocked (permissions, an insecure page): say so, so the text can be selected by
      // hand.
      setState("failed");
      onFailed?.(); // e.g. unfold the text, so it can be selected by hand
    }
    setTimeout(() => setState("idle"), 2500);
  }

  const shown =
    state === "copied"
      ? "Copied"
      : state === "failed"
        ? "Couldn't copy: select the text"
        : (short ?? label);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={copy}
      className="pointer-coarse:h-11"
      aria-label={`${label}: ${state === "copied" ? "copied" : state === "failed" ? "couldn't copy, select the text instead" : "copy to clipboard"}`}
    >
      {state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{shown}</span>
    </Button>
  );
}

/** A key or other secret-looking value in monospace, with a copy button. */
export function KeyField({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 font-mono text-sm">
        {value}
      </code>
      <CopyButton value={value} label={label} />
    </div>
  );
}
