import { CopyButton } from "@/components/copy-button";

/** A labelled code block with a copy button. Shared by the first-trace checklist and the docs. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-xs font-medium text-muted-foreground">{label}</span>
        <CopyButton value={code} label={`Copy ${label.toLowerCase()}`} short="Copy" />
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs leading-relaxed [overflow-wrap:anywhere]">
        {code}
      </pre>
    </div>
  );
}
