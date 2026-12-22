#!/usr/bin/env node
/**
 * Entry point of the DevLens MCP server (the `devlens-mcp` command). An agent starts it and talks
 * to it over stdin/stdout, so nothing but MCP messages may go to stdout: problems go to stderr.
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
