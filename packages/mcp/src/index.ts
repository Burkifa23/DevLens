#!/usr/bin/env node
/**
 * Entry point of the DevLens MCP server (Task 13). An AI agent such as Claude Code starts it with
 *
 *   claude mcp add devlens --env DEVLENS_URL=… --env DEVLENS_READ_TOKEN=rt_… -- npx -y @devlenshq/mcp
 *
 * and talks to it over stdin/stdout. Published to npm as JavaScript (`dist/index.js`, the
 * `devlens-mcp` command); inside the repository plain `node` also runs this TypeScript directly
 * (type stripping, Node ≥ 22.18). Nothing but MCP messages may be written to stdout, so problems
 * go to stderr.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createDevLensClient } from "./client.ts";
import { createServer } from "./server.ts";

const baseUrl = process.env.DEVLENS_URL;
const token = process.env.DEVLENS_READ_TOKEN;
if (!baseUrl || !token) {
  console.error(
    "DevLens MCP server: set DEVLENS_URL (the dashboard address) and DEVLENS_READ_TOKEN (an rt_ token from the project's Keys & settings page).",
  );
  process.exit(1);
}

await createServer(createDevLensClient({ baseUrl, token })).connect(new StdioServerTransport());
