import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, test } from "vitest";
import { createDevLensClient } from "./client.ts";
import { createServer } from "./server.ts";

const TOKEN = `rt_${"b".repeat(32)}`;
const TRACE = "f".repeat(32);

/** Connects an MCP client to a DevLens server whose HTTP calls go to `handler`. */
async function connect(handler: (url: string) => Response) {
  const urls: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return handler(String(input));
  }) as typeof fetch;
  const server = createServer(createDevLensClient({ baseUrl: "http://dash:3000/", token: TOKEN, fetch: fetchFn }));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { client, urls };
}

const text = (result: unknown) => (result as { content: { type: string; text: string }[] }).content[0]!.text;

describe("DevLens MCP server", () => {
  test("lists tools with readOnlyHint", async () => {
    const { client } = await connect(() => new Response("{}"));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["get_trace_context", "list_failed_traces"]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.description).toMatch(/evidence/i);
    }
  });

  test("list_failed_traces formats lines with dashboard links", async () => {
    const { client, urls } = await connect(() =>
      Response.json({
        projectId: "p1",
        traces: [{ traceId: TRACE, rootName: "Generate report", startTime: "2026-11-30T22:46:14.330Z", durationMs: 202, spanCount: 3, hasError: true }],
      }),
    );
    const result = await client.callTool({ name: "list_failed_traces", arguments: {} });
    expect(urls).toEqual(["http://dash:3000/api/v1/traces?errors=1&limit=5"]);
    expect(text(result)).toBe(
      `Generate report — ${TRACE} — 2026-11-30T22:46:14.330Z — 202 ms — 3 spans — http://dash:3000/projects/p1/traces/${TRACE}`,
    );
  });

  test("list_failed_traces says so when nothing failed", async () => {
    const { client } = await connect(() => Response.json({ projectId: "p1", traces: [] }));
    expect(text(await client.callTool({ name: "list_failed_traces", arguments: { limit: 20 } }))).toBe("No failing traces.");
  });

  test("get_trace_context returns the markdown unchanged", async () => {
    const md = "# DevLens failure report\n\n```text\nsummary\n```\n";
    const { client, urls } = await connect(() => new Response(md));
    const result = await client.callTool({ name: "get_trace_context", arguments: { traceId: TRACE } });
    expect(urls).toEqual([`http://dash:3000/api/v1/traces/${TRACE}/context?format=markdown`]);
    expect(text(result)).toBe(md);
  });

  test("rejects a malformed traceId without calling DevLens", async () => {
    const { client, urls } = await connect(() => new Response("{}"));
    const result = await client.callTool({ name: "get_trace_context", arguments: { traceId: "../../etc" } });
    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
  });

  test("maps 401 to a rotation hint and never echoes the token", async () => {
    const { client } = await connect(() => Response.json({ error: "Missing or invalid read token" }, { status: 401 }));
    for (const call of [
      { name: "list_failed_traces", arguments: {} },
      { name: "get_trace_context", arguments: { traceId: TRACE, format: "json" } },
    ]) {
      const result = await client.callTool(call);
      expect(result.isError).toBe(true);
      expect(text(result)).toBe("Read token rejected. Create a new one in the project's Keys & settings page.");
      expect(JSON.stringify(result)).not.toContain(TOKEN);
    }
  });
});
