"use client";

import { useState, useTransition } from "react";
import { CopyButton, KeyField } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createReadTokenAction } from "../../actions";

/**
 * "Agent access (MCP)" card on the settings page (Task 12). Creates or replaces the project's
 * read token, then shows it once, together with the command that registers the DevLens MCP
 * server (Task 13) in Claude Code.
 *
 * `origin` is the dashboard address the page is being viewed on, so the command points the agent
 * at the right dashboard locally and when deployed. The clone path stays a literal placeholder:
 * the server can't know where the repository lives on the user's machine.
 */
export function ReadTokenCard({ projectId, hasToken, origin }: { projectId: string; hasToken: boolean; origin: string }) {
  const [token, setToken] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function create() {
    startTransition(async () => {
      const result = await createReadTokenAction(projectId);
      setToken(result.token);
      setError(result.error);
    });
  }

  const command = token
    ? `claude mcp add devlens --env DEVLENS_URL=${origin} --env DEVLENS_READ_TOKEN=${token} -- node <path to your DevLens clone>/packages/mcp/src/index.ts`
    : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agent access (MCP)</CardTitle>
        <CardDescription>
          A read token lets your AI coding agent list this project&apos;s failing traces and fetch their context. It
          can only read, and only this project. Like the secret key, it is shown once and only its hash is stored.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {token ? (
          <>
            <div className="grid gap-1">
              <span className="text-sm font-medium">Read token (copy it now, it won&apos;t be shown again)</span>
              <KeyField value={token} label="Copy read token" />
            </div>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Register the MCP server in Claude Code</span>
              <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">{command}</pre>
              <div>
                <CopyButton value={command} label="Copy command" />
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {hasToken
              ? "A read token exists. Replacing it stops the old one working immediately."
              : "No read token yet."}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-status-error">
            {error}
          </p>
        )}
        <div>
          <Button type="button" variant="outline" onClick={create} disabled={pending}>
            {pending ? "Creating…" : hasToken || token ? "Replace read token" : "Create read token"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
