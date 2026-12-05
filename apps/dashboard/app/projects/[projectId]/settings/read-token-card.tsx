"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CopyButton, KeyField } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings-section";
import { claudeCodeCommand, mcpJsonConfig } from "@/lib/mcp-setup";
import { createReadTokenAction, revokeReadTokenAction } from "../../actions";

/**
 * "Agent access (MCP)" section of the settings page (Task 12). Creates or replaces the project's
 * read token, then shows it once with two ways to register the DevLens MCP server (Task 13):
 * the Claude Code command, and the JSON config other MCP clients (Cursor, Claude Desktop,
 * VS Code, …) accept. Both come from lib/mcp-setup.ts.
 *
 * `origin` is the dashboard address the page is being viewed on, so the setup points the agent
 * at the right dashboard locally and when deployed.
 */
export function ReadTokenCard({
  projectId,
  hasToken,
  origin,
}: {
  projectId: string;
  hasToken: boolean;
  origin: string;
}) {
  const [token, setToken] = useState<string>();
  const [error, setError] = useState<string>();
  // Which button started the request, so only that one says what it is doing.
  const [busy, setBusy] = useState<"create" | "revoke">();
  const [pending, startTransition] = useTransition();
  // After "Turn off", the page reloads with hasToken false; until then, trust what the action said.
  const [revoked, setRevoked] = useState(false);
  const active = !revoked && (hasToken || !!token);

  function create() {
    setBusy("create");
    startTransition(async () => {
      const result = await createReadTokenAction(projectId);
      setToken(result.token);
      setError(result.error);
      if (result.token) setRevoked(false);
    });
  }

  /**
   * Clears the token's hash: the current token stops working at once (a leak, or no agent needed).
   */
  function revoke() {
    setBusy("revoke");
    startTransition(async () => {
      const result = await revokeReadTokenAction(projectId);
      setError(result.error);
      if (!result.error) {
        setToken(undefined);
        setRevoked(true);
      }
    });
  }

  const command = token ? claudeCodeCommand(origin, token) : "";
  const json = token ? mcpJsonConfig(origin, token) : "";

  return (
    <SettingsSection
      title="Agent access (MCP)"
      description={
        <>
          A read token lets your AI coding agent list this project&apos;s failing traces and fetch
          their context. It can only read, and only this project. Like the secret key, it is shown
          once and only its hash is stored.{" "}
          <Link href="/docs/ai-agents#mcp" className="underline underline-offset-4">
            How to connect an agent
          </Link>
          .
        </>
      }
    >
      {token ? (
        <>
          <div className="grid gap-1">
            <span className="text-sm font-medium">
              Read token (copy it now, it won&apos;t be shown again)
            </span>
            <KeyField value={token} label="Copy read token" />
          </div>
          <p className="text-sm text-muted-foreground">
            Works with any MCP-capable agent. Both setups below run the server from npm with{" "}
            <code className="font-mono">npx</code>, so all you need is Node.js 20 or newer.
          </p>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Claude Code: run in your project folder</span>
            <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">
              {command}
            </pre>
            <div>
              <CopyButton value={command} label="Copy command" />
            </div>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">
              Cursor, Claude Desktop and other MCP clients: add to the MCP config
            </span>
            <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap break-all">
              {json}
            </pre>
            <p className="text-xs text-muted-foreground">
              Cursor: <code className="font-mono">.cursor/mcp.json</code>. VS Code:{" "}
              <code className="font-mono">.vscode/mcp.json</code>, with the{" "}
              <code className="font-mono">devlens</code> entry under{" "}
              <code className="font-mono">&quot;servers&quot;</code> instead of{" "}
              <code className="font-mono">&quot;mcpServers&quot;</code>.
            </p>
            <div>
              <CopyButton value={json} label="Copy JSON config" />
            </div>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {active
            ? "A read token exists. Replacing it, or turning agent access off, stops the old one working immediately."
            : revoked
              ? "Agent access is off: no read token works for this project."
              : "No read token yet."}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={create} disabled={pending}>
          {pending && busy === "create"
            ? "Creating…"
            : active
              ? "Replace read token"
              : "Create read token"}
        </Button>
        {active && (
          <Button type="button" variant="ghost" onClick={revoke} disabled={pending}>
            {pending && busy === "revoke" ? "Turning off…" : "Turn off agent access"}
          </Button>
        )}
      </div>
    </SettingsSection>
  );
}
