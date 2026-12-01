/**
 * The setup text the settings page shows after creating a read token (Tasks 12–13): how to
 * register the DevLens MCP server in an AI agent. MCP is an open standard, so the same server
 * works with Claude Code (one command) and with Cursor, Claude Desktop, VS Code, Windsurf and
 * others (a JSON config). Both texts are built here so they always describe the same server.
 */

/**
 * The MCP server's entry file. The clone path stays a literal placeholder: the dashboard can't
 * know where the repository lives on the user's machine.
 */
export const MCP_ENTRY = "<path to your DevLens clone>/packages/mcp/src/index.ts";

/** The `claude mcp add` command for Claude Code. */
export function claudeCodeCommand(origin: string, token: string): string {
  return `claude mcp add devlens --env DEVLENS_URL=${origin} --env DEVLENS_READ_TOKEN=${token} -- node ${MCP_ENTRY}`;
}

/**
 * The `mcpServers` JSON most other MCP clients accept (Cursor's `.cursor/mcp.json`, Claude
 * Desktop's config). VS Code's `.vscode/mcp.json` takes the same entry under `"servers"`.
 */
export function mcpJsonConfig(origin: string, token: string): string {
  const config = {
    mcpServers: {
      devlens: { command: "node", args: [MCP_ENTRY], env: { DEVLENS_URL: origin, DEVLENS_READ_TOKEN: token } },
    },
  };
  return JSON.stringify(config, null, 2);
}
