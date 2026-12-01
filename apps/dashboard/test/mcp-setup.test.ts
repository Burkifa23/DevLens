import { expect, test } from "vitest";
import { claudeCodeCommand, mcpJsonConfig, MCP_ENTRY } from "@/lib/mcp-setup";

const ORIGIN = "https://devlens.example.com";
const TOKEN = `rt_${"a".repeat(32)}`;

test("Claude Code command registers the server with both env variables", () => {
  expect(claudeCodeCommand(ORIGIN, TOKEN)).toBe(
    `claude mcp add devlens --env DEVLENS_URL=${ORIGIN} --env DEVLENS_READ_TOKEN=${TOKEN} -- node ${MCP_ENTRY}`,
  );
});

test("JSON config is valid and describes the same server for other MCP clients", () => {
  expect(JSON.parse(mcpJsonConfig(ORIGIN, TOKEN))).toEqual({
    mcpServers: {
      devlens: { command: "node", args: [MCP_ENTRY], env: { DEVLENS_URL: ORIGIN, DEVLENS_READ_TOKEN: TOKEN } },
    },
  });
});

test("the entry path is a visible placeholder for the user's clone", () => {
  expect(MCP_ENTRY).toBe("<path to your DevLens clone>/packages/mcp/src/index.ts");
});
