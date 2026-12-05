"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateSettingsAction, type SettingsState } from "../../actions";

/**
 * The editable part of a project's settings: which sites may send browser spans with the public
 * key, and the GitHub repository source links point at. Validated on the server with the same
 * rules as creating a project; errors and "Saved" are announced.
 */
export function OriginsForm({
  projectId,
  origins,
  repoUrl,
}: {
  projectId: string;
  origins: string[];
  repoUrl: string | null;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    updateSettingsAction.bind(null, projectId),
    {
      values: { origins: origins.join("\n"), repoUrl: repoUrl ?? "" },
    },
  );
  return (
    <form action={action} className="grid max-w-xl gap-4">
      <div className="grid gap-2">
        <Label htmlFor="origins">Allowed origins</Label>
        <Textarea
          id="origins"
          name="origins"
          rows={3}
          defaultValue={state.values?.origins}
          aria-describedby="origins-help"
          className="font-mono text-sm"
        />
        <p id="origins-help" className="text-sm text-muted-foreground">
          One per line, for example <code className="font-mono">http://localhost:3000</code>. Only
          browsers on these sites can send spans with the public key.
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="repoUrl">GitHub repository (optional)</Label>
        <Input
          id="repoUrl"
          name="repoUrl"
          type="url"
          defaultValue={state.values?.repoUrl}
          aria-describedby="repo-help"
        />
        <p id="repo-help" className="text-sm text-muted-foreground">
          Lets the explorer link a failing step to the exact line of code.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <p
          role="status"
          aria-live="polite"
          className={state.error ? "text-sm text-status-error" : "text-sm text-muted-foreground"}
        >
          {state.error ?? (state.saved ? "Saved." : "")}
        </p>
      </div>
    </form>
  );
}
