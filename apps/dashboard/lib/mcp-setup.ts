/**
 * The setup text the settings page and the docs show for registering the DevLens MCP server in
 * an AI agent (Tasks 12–13). MCP is an open standard, so the same server works with Claude Code
 * (one command) and with Cursor, Claude Desktop, VS Code, Windsurf and others (a JSON config).
 * Both texts are built here so they always describe the same server.
 */

/**
 * The MCP server's npm package. Agents start it with `npx -y`, which downloads it on first use,
 * so nobody needs a copy of the DevLens repository (packages/mcp is published from there).
 */
export const MCP_PACKAGE = "@devlenshq/mcp";

/** The `claude mcp add` command for Claude Code. */
export function claudeCodeCommand(origin: string, token: string): string {
  return `claude mcp add devlens --env DEVLENS_URL=${origin} --env DEVLENS_READ_TOKEN=${token} -- npx -y ${MCP_PACKAGE}`;
}

/**
 * The `mcpServers` JSON most other MCP clients accept (Cursor's `.cursor/mcp.json`, Claude
 * Desktop's config). VS Code's `.vscode/mcp.json` takes the same entry under `"servers"`.
 */
export function mcpJsonConfig(origin: string, token: string): string {
  const config = {
    mcpServers: {
      devlens: {
        command: "npx",
        args: ["-y", MCP_PACKAGE],
        env: { DEVLENS_URL: origin, DEVLENS_READ_TOKEN: token },
      },
    },
  };
  return JSON.stringify(config, null, 2);
}

/**
 * What the landing page's "Ask your agent" copies: a request an AI coding agent can act on in
 * your repository. It points at this DevLens's setup guides rather than repeating them, and keeps
 * keys out of the chat and out of git.
 */
export function agentSetupPrompt(origin: string): string {
  return [
    `Set up DevLens (${origin}) in this project, so a failing request can be traced from the browser through the server to the database.`,
    `If this is a Next.js app, follow ${origin}/docs/quickstart. For any other backend, follow ${origin}/docs/other-languages (OpenTelemetry).`,
    `Read the guide first, then make the changes. Put the keys in environment variables: I'll paste them from Keys & settings in the DevLens dashboard. Never commit the secret key.`,
  ].join("\n\n");
}
