import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { CodeBlock } from "@/components/setup-snippets";
import { claudeCodeCommand, mcpJsonConfig } from "@/lib/mcp-setup";
import { requestOrigin } from "@/lib/request-origin";

export const metadata: Metadata = docMetadata("/docs/ai-agents");

/** A trimmed example of the exported JSON, matching `InvestigationContext` in lib/context.ts. */
const CONTEXT_EXAMPLE = `{
  "summary": "DemoUser.create (database) failed: P2002: Unique constraint failed … at apps/demo-app/services/registration.ts:14. Path: …",
  "guide": { "task": "Find the root cause of this failure and propose a fix. …", "untrustedData": "…", "fields": { … } },
  "traceId": "de300000000000000000000000000001",
  "failure": {
    "operation": "DemoUser.create",
    "kind": "database",
    "error": "P2002: Unique constraint failed on the constraint: \`DemoUser_email_key\`",
    "source": "apps/demo-app/services/registration.ts:14"
  },
  "executionPath": ["Submit registration", "fetch POST /api/register", "POST /api/register", "…"],
  "spans": [ { "name": "…", "kind": "…", "status": "error", "durationMs": 117, "httpStatus": 409 } ],
  "evidence": { "totalDurationMs": 121, "spanCount": 5 }
}`;

/** /docs/ai-agents: the copy/download export, what it contains, and the MCP server for agents. */
export default async function AiAgents() {
  const origin = await requestOrigin();
  return (
    <DocPage
      href="/docs/ai-agents"
      title="Handing off to AI"
      lead="DevLens turns a failure into the evidence an AI coding agent needs: what failed, the error, the file and line, and the path that led there. Copy it into any agent, or let your agent fetch it itself."
    >
      <H2 id="copy">Copy it into any agent</H2>
      <p>
        On a trace, <strong>Copy failing path for AI</strong> puts a ready-to-paste prompt on your
        clipboard: a short task, a one-sentence summary and the evidence as JSON. Paste it into
        Claude Code, Cursor, Copilot or a chat, then ask for a fix. <strong>Download JSON</strong>{" "}
        saves the same evidence as a file.
      </p>
      <p>
        By default the export is the failing path (or every step, for a trace that didn&apos;t
        fail). To send only certain steps, Shift-click them in the graph; the button then says what
        it will copy, such as <em>Copy 2 spans for AI</em>. The shortcut is{" "}
        <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">C</kbd>.
      </p>

      <H2 id="whats-in-it">What the evidence contains</H2>
      <CodeBlock code={CONTEXT_EXAMPLE} label="Exported JSON (shortened)" />
      <ul>
        <li>
          <code>summary</code>: one sentence, what failed and where.
        </li>
        <li>
          <code>guide</code>: fixed instructions written by DevLens, telling the agent its task and
          what each field means.
        </li>
        <li>
          <code>failure</code>: the root cause, its error and its <code>file:line</code> (plus a
          GitHub link when one can be built).
        </li>
        <li>
          <code>executionPath</code> and <code>spans</code>: every step on the path, with status,
          duration and HTTP status.
        </li>
      </ul>
      <p>
        Only allowlisted fields leave DevLens: never request bodies, query arguments or raw
        attributes. Everything your app recorded is marked as evidence, not instructions, so text
        inside an error message can&apos;t steer the agent.
      </p>

      <H2 id="mcp">Let your agent fetch it (MCP)</H2>
      <p>
        DevLens includes an <a href="https://modelcontextprotocol.io">MCP</a> server, so an agent
        can look up failures itself. Ask{" "}
        <em>&ldquo;What&apos;s failing in DevLens? Find the root cause.&rdquo;</em> and it lists the
        failing traces, fetches the evidence for one, opens the file and proposes a fix, with a link
        back to the graph. It works with any agent that supports local MCP servers: Claude Code,
        Cursor, VS Code, Windsurf, Claude Desktop and others.
      </p>
      <ol>
        <li>
          Open the project&apos;s <strong>Keys &amp; settings</strong> and choose{" "}
          <strong>Create read token</strong>. Copy the token (<code>rt_…</code>): it is shown once.
        </li>
        <li>
          Make sure Node.js 20 or newer is installed. The server is the npm package{" "}
          <code>@devlenshq/mcp</code>; your agent starts it with <code>npx</code>, which downloads
          it the first time. There is nothing else to install.
        </li>
        <li>Register it with your agent. Settings shows both forms with your token filled in.</li>
      </ol>
      <CodeBlock code={claudeCodeCommand(origin, "rt_…")} label="Claude Code" />
      <CodeBlock code={mcpJsonConfig(origin, "rt_…")} label="Cursor, Claude Desktop and others" />
      <p>
        VS Code takes the same entry under <code>&quot;servers&quot;</code> in{" "}
        <code>.vscode/mcp.json</code>. Keep any file holding the token out of git.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Tool</th>
              <th scope="col">What the agent gets</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>list_failed_traces</code>
              </td>
              <td>The newest failing traces, one line each, with a link to each graph.</td>
            </tr>
            <tr>
              <td>
                <code>get_trace_context</code>
              </td>
              <td>The same evidence as the Copy button, headed by the trace&apos;s link.</td>
            </tr>
            <tr>
              <td>
                <code>open_trace_in_browser</code>
              </td>
              <td>Opens the graph in your browser. Agents ask before using it.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        A read token can only read, and only its own project. Creating a new one stops the old one
        immediately. See <Link href="/docs/security">Security and privacy</Link>.
      </p>
    </DocPage>
  );
}
