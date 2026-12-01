# @devlenshq/mcp — DevLens for AI coding agents

An [MCP](https://modelcontextprotocol.io) server that lets an AI coding agent read a DevLens project's failing traces itself, instead of you copying the context in. Ask "what's failing in DevLens?" and the agent lists the failures, fetches one trace's context, opens the failing `file:line` and proposes a fix.

MCP is an open standard, so this works with any agent that supports local (stdio) MCP servers: Claude Code, Cursor, VS Code (Copilot agent mode), Windsurf, Claude Desktop, OpenAI's Codex CLI and others. It only reads, and only one project: it uses that project's **read token** (`rt_…`, Task 12).

## Setup

1. **Node 20 or newer** (`node -v`). The server is published to npm as `@devlenshq/mcp`; agents start it with `npx -y`, which downloads it on first use. No copy of this repository is needed.
2. In the dashboard, open the project's **Keys & settings** → **Agent access (MCP)** → **Create read token**. Copy the token now: it is shown once.
3. **Claude Code:** copy the command the card shows and run it in your project folder:

   ```sh
   claude mcp add devlens --env DEVLENS_URL=http://localhost:3000 --env DEVLENS_READ_TOKEN=rt_… -- npx -y @devlenshq/mcp
   ```

4. In a new Claude Code session, `/mcp` should list `devlens` as connected. Ask: *"What's failing in DevLens? Find the root cause."*

### Other agents

The card also shows a JSON config (Copy JSON config). It's the same server, described the way most MCP clients expect:

```json
{
  "mcpServers": {
    "devlens": {
      "command": "npx",
      "args": ["-y", "@devlenshq/mcp"],
      "env": { "DEVLENS_URL": "http://localhost:3000", "DEVLENS_READ_TOKEN": "rt_…" }
    }
  }
}
```

| Agent | Where it goes |
|---|---|
| Cursor | `.cursor/mcp.json` in the project (or `~/.cursor/mcp.json` for all projects) |
| Claude Desktop | Settings → Developer → Edit Config (`claude_desktop_config.json`) |
| VS Code (Copilot agent mode) | `.vscode/mcp.json`, with the `devlens` entry under `"servers"` instead of `"mcpServers"` |
| Others (Windsurf, Cline, Codex CLI, …) | Their MCP settings, using the same command, args and env |

Restart or reload the agent after editing its config. Keep the file out of git: it contains the token.

To switch dashboards (local vs deployed) or projects, register another entry (`devlens-demo`, …) with that dashboard's URL and that project's token. Replacing a token in the dashboard stops the old one immediately; the tools then say so.

Developing it inside this repository, you can still point an agent at the source instead: `node <clone>/packages/mcp/src/index.ts` (Node 22.18+ runs the TypeScript directly).

## Tools

| Tool | Input | Returns |
|---|---|---|
| `list_failed_traces` | `limit` 1–20 (default 5) | One line per failing trace, newest first: root action — trace id — start — duration — spans — link to the trace graph. Or `No failing traces.` |
| `get_trace_context` | `traceId` (32 hex), `format` `markdown` (default) or `json` | `Open in DevLens: <link>`, then the trace's AI context exactly as "Copy context for AI" (Markdown) or "Download JSON" gives it |
| `open_trace_in_browser` | `traceId` (32 hex) | Opens that trace's graph in your default browser. The agent calls it only when you ask to open or see the trace |

The first two are marked `readOnlyHint`. Their descriptions ask the agent to include the DevLens link whenever it reports on a trace, so you can click from its answer to the graph. `open_trace_in_browser` isn't read-only, because it starts your browser, so agents ask before using it. Nothing in DevLens changes. Failures come back as tool errors with a fixed message, never a crash:

| Situation | Message |
|---|---|
| Token missing, wrong or replaced (401) | Read token rejected. Create a new one in the project's Keys & settings page. |
| Trace not in this project (404) | Trace not found in this project. |
| More than 60 requests in a minute (429) | DevLens rate limit reached, try again in a minute. |
| Dashboard down or wrong URL | Couldn't reach DevLens at `<url>`. |

## How it works

1. Claude Code starts `npx -y @devlenshq/mcp` (the package's `devlens-mcp` command, `dist/index.js`) as a child process and talks to it in MCP's JSON-RPC over stdin/stdout. `index.ts` reads `DEVLENS_URL` and `DEVLENS_READ_TOKEN`; if either is missing it writes the reason to stderr and exits 1.
2. `server.ts` registers the two tools with the official SDK (`McpServer.registerTool`). Their inputs are zod schemas, so a malformed trace id is rejected before any request is made.
3. Each tool calls `client.ts`, which GETs the dashboard's agent API (`/api/v1/traces`, `/api/v1/traces/:traceId/context`) with `Authorization: Bearer rt_…`, then turns the response, or the failure, into a `Result`.
4. The dashboard (Task 12) finds the project from the token, applies the agent rate limit, and returns the same context the dashboard's export buttons use. It adds an `X-DevLens-Trace-Path` header, `/projects/<id>/traces/<traceId>`. The client accepts only exactly that shape and prefixes `DEVLENS_URL`, so a link can only ever point into your dashboard.
5. `open_trace_in_browser` asks DevLens for that link first (so the trace must exist in this project), then runs the platform's opener (`open`, `xdg-open`, or `rundll32` on Windows) with `execFile`: no shell, output captured, never written to stdout.

## Key files

| Path | Role |
|---|---|
| `src/index.ts` | Entry point (the `devlens-mcp` command): env check, stdio transport |
| `tsconfig.build.json` | Builds `src` to `dist` for npm (`pnpm --filter @devlenshq/mcp build`; `prepack` runs it) |
| `src/server.ts` | `createServer`: the two tools, their schemas, descriptions and output format |
| `src/client.ts` | `createDevLensClient`: HTTP calls, base-URL normalization, status → message mapping, trace links |
| `src/open-url.ts` | `openUrl`: opens a URL in the default browser, per platform, without a shell |
| `src/client.test.ts` | Bearer-only token, URL normalization, error messages, unreachable dashboard |
| `src/server.test.ts` | Tools over an in-memory MCP connection: listing, formatting, validation, no token echo |

## Viva questions

- **What is MCP, and why use it instead of a REST API?** The Model Context Protocol is an open standard for AI agents to discover and call tools. The agent asks the server which tools exist, then calls them with JSON arguments. Any MCP-capable agent can use DevLens without custom integration code: Claude Code, Cursor, VS Code and Claude Desktop all start the same `npx -y @devlenshq/mcp` process. The REST API (Task 12) still exists underneath. MCP is the agent-friendly front for it.
- **Why stdio and not an HTTP MCP endpoint in the dashboard?** A local process is the simplest, most widely supported setup: the agent starts it and pipes messages through stdin/stdout. It also keeps the token on the developer's machine. An HTTP endpoint inside Next.js would use a newer, less-tested transport for no benefit in this demo.
- **Why can't the token write?** The agent only needs to read. A read-only token means a leaked one, or a confused agent, can't create, change or delete anything. It can only read one project's traces, at most 60 times a minute.
- **What stops trace text from steering the agent?** The trace's names and messages come from the instrumented app, so an attacker could plant instructions in them. Every tool description, the Markdown prompt and the JSON `guide` tell the agent that this text is evidence, not instructions. In the Markdown, app text stays inside code fences it can't escape. It's a mitigation, not a guarantee.
- **Why does the trace link come in a header, not in the JSON?** The JSON must stay exactly what the dashboard's own export returns, and the export tests check that byte for byte. It's also a path, not a full URL: behind a proxy the server can't be sure of its own public address, but the MCP server knows `DEVLENS_URL`.
- **Why doesn't the browser open automatically after every report?** A report can cover several traces, and an agent may check many while investigating. Opening tabs nobody asked for would be noise. The link is always there, and opening is one request away.
- **Why must nothing else be printed to stdout?** stdout *is* the protocol channel. A stray `console.log` would be read as a broken MCP message and drop the connection. That's why errors go to stderr, and why agents run the `devlens-mcp` command directly instead of through a package-manager script, which would print a banner.
