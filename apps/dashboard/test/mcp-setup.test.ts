import { expect, test } from "vitest";
import { claudeCodeCommand, mcpJsonConfig, MCP_PACKAGE } from "@/lib/mcp-setup";

const ORIGIN = "https://devlens.example.com";
const TOKEN = `rt_${"a".repeat(32)}`;

test("Claude Code command runs the published server with npx and both env variables", () => {
  expect(claudeCodeCommand(ORIGIN, TOKEN)).toBe(
    `claude mcp add devlens --env DEVLENS_URL=${ORIGIN} --env DEVLENS_READ_TOKEN=${TOKEN} -- npx -y @devlenshq/mcp`,
  );
});

test("JSON config is valid and describes the same server for other MCP clients", () => {
  expect(JSON.parse(mcpJsonConfig(ORIGIN, TOKEN))).toEqual({
    mcpServers: {
      devlens: { command: "npx", args: ["-y", "@devlenshq/mcp"], env: { DEVLENS_URL: ORIGIN, DEVLENS_READ_TOKEN: TOKEN } },
    },
  });
});

test("the server is the published npm package, so no clone is needed", () => {
  expect(MCP_PACKAGE).toBe("@devlenshq/mcp");
});
