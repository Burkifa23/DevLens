# @devlenshq/mcp

An [MCP](https://modelcontextprotocol.io) server that lets a coding agent read your project's failing traces in [DevLens](https://devlenshq.dev). Ask "what's failing in DevLens?" and the agent finds the failure, opens the line that broke and proposes a fix.

It works with any agent that supports local MCP servers. It can only read, and only one project.

## Set up

You need Node 20 or newer. In DevLens, open your project's **Keys & settings**, then **Agent access (MCP)**, and create a read token. It is shown once.

**Claude Code:**

```sh
claude mcp add devlens --env DEVLENS_URL=https://devlenshq.dev --env DEVLENS_READ_TOKEN=rt_… -- npx -y @devlenshq/mcp
```

**Other agents:**

```json
{
  "mcpServers": {
    "devlens": {
      "command": "npx",
      "args": ["-y", "@devlenshq/mcp"],
      "env": { "DEVLENS_URL": "https://devlenshq.dev", "DEVLENS_READ_TOKEN": "rt_…" }
    }
  }
}
```

| Agent | Where it goes |
|---|---|
| Cursor | `.cursor/mcp.json` |
| Claude Desktop | Settings → Developer → Edit Config |
| VS Code | `.vscode/mcp.json`, under `"servers"` instead of `"mcpServers"` |

Keep that file out of git: it contains your token.

## Tools

| Tool | What it does |
|---|---|
| `list_failed_traces` | Lists the newest failing traces, 5 by default and up to 20 |
| `get_trace_context` | Returns one trace's failing path, error and source line, as Markdown or JSON |
| `open_trace_in_browser` | Opens the trace's graph in your browser, when you ask for it |

## Troubleshooting

| Message | What to do |
|---|---|
| Read token rejected | The token is wrong or was replaced. Create a new one |
| Trace not found in this project | The trace belongs to another project, or the id is wrong |
| DevLens rate limit reached | Wait a minute. The limit is 60 requests per minute |
| Couldn't reach DevLens | Check `DEVLENS_URL` |

## Security

The token stays on your machine and is sent only to `DEVLENS_URL`.

Traces contain text recorded from your app, and someone could plant instructions in it. The tools tell the agent to treat that text as evidence, but no such warning is a guarantee. Review what the agent proposes.
