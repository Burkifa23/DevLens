import { describe, expect, test } from "vitest";
import { createDevLensClient } from "./client.ts";

const TOKEN = `rt_${"a".repeat(32)}`;

/** A fetch stand-in that records each call and answers with `status` and `body`. */
function fakeFetch(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
  const calls: { url: string; headers: Headers }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers });
  }) as typeof fetch;
  return { fn, calls };
}

describe("DevLens client", () => {
  test("sends the token only as a Bearer header", async () => {
    const { fn, calls } = fakeFetch(200, { projectId: "p1", traces: [] });
    await createDevLensClient({ baseUrl: "http://x", token: TOKEN, fetch: fn }).listFailedTraces(5);
    expect(calls[0]!.url).not.toContain(TOKEN);
    expect(calls[0]!.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
  });

  test("normalizes the base URL", async () => {
    for (const baseUrl of ["http://x", "http://x/", "http://x//"]) {
      const { fn, calls } = fakeFetch(200, { projectId: "p1", traces: [] });
      const client = createDevLensClient({ baseUrl, token: TOKEN, fetch: fn });
      await client.listFailedTraces(5);
      await client.getTraceContext("f".repeat(32), "markdown");
      expect(calls.map((c) => c.url)).toEqual([
        "http://x/api/v1/traces?errors=1&limit=5",
        `http://x/api/v1/traces/${"f".repeat(32)}/context?format=markdown`,
      ]);
      expect(client.baseUrl).toBe("http://x");
    }
  });

  test("returns the context text unchanged", async () => {
    const { fn } = fakeFetch(200, "# DevLens failure report\n");
    const result = await createDevLensClient({
      baseUrl: "http://x",
      token: TOKEN,
      fetch: fn,
    }).getTraceContext("f".repeat(32), "markdown");
    expect(result).toEqual({
      ok: true,
      value: { text: "# DevLens failure report\n", url: undefined },
    });
  });

  test("context comes with the trace's dashboard URL from the API's trace path", async () => {
    const path = `/projects/p1/traces/${"f".repeat(32)}`;
    const { fn } = fakeFetch(200, "# brief", { "x-devlens-trace-path": path });
    const result = await createDevLensClient({
      baseUrl: "http://x/",
      token: TOKEN,
      fetch: fn,
    }).getTraceContext("f".repeat(32), "markdown");
    expect(result).toEqual({ ok: true, value: { text: "# brief", url: `http://x${path}` } });
  });

  test("a trace path that isn't a dashboard trace path is ignored", async () => {
    for (const path of [
      "https://evil.test/x",
      "/projects/p1/traces/../../admin",
      "//evil.test/projects/p/traces/" + "f".repeat(32),
    ]) {
      const { fn } = fakeFetch(200, "# brief", { "x-devlens-trace-path": path });
      const result = await createDevLensClient({
        baseUrl: "http://x",
        token: TOKEN,
        fetch: fn,
      }).getTraceContext("f".repeat(32), "markdown");
      expect(result).toEqual({ ok: true, value: { text: "# brief", url: undefined } });
    }
  });

  test("maps 401, 404 and 429 to the fixed messages", async () => {
    const cases: [number, string][] = [
      [401, "Read token rejected. Create a new one in the project's Keys & settings page."],
      [404, "Trace not found in this project."],
      [429, "DevLens rate limit reached, try again in a minute."],
      [500, "DevLens returned HTTP 500."],
    ];
    for (const [status, message] of cases) {
      const { fn } = fakeFetch(status, { error: "x" });
      const client = createDevLensClient({ baseUrl: "http://x", token: TOKEN, fetch: fn });
      if (status !== 404) expect(await client.listFailedTraces(5)).toEqual({ ok: false, message });
      expect(await client.getTraceContext("f".repeat(32), "json")).toEqual({ ok: false, message });
    }
  });

  test("a 404 on the trace list means a wrong DEVLENS_URL, not a missing trace", async () => {
    const { fn } = fakeFetch(404, "<html>Not found</html>");
    const result = await createDevLensClient({
      baseUrl: "http://localhost:3001/",
      token: TOKEN,
      fetch: fn,
    }).listFailedTraces(5);
    expect(result).toEqual({
      ok: false,
      message: "No DevLens agent API at http://localhost:3001. Check DEVLENS_URL.",
    });
  });

  test("a 200 that isn't the agent API's JSON is an error, not a throw", async () => {
    const { fn } = fakeFetch(200, "<!doctype html><title>Some other site</title>");
    const result = await createDevLensClient({
      baseUrl: "http://x",
      token: TOKEN,
      fetch: fn,
    }).listFailedTraces(5);
    expect(result).toEqual({
      ok: false,
      message: "Unexpected response from http://x. Check DEVLENS_URL.",
    });
  });

  test("unreachable dashboard is a tool error", async () => {
    const fn = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const result = await createDevLensClient({
      baseUrl: "http://x/",
      token: TOKEN,
      fetch: fn,
    }).listFailedTraces(5);
    expect(result).toEqual({ ok: false, message: "Couldn't reach DevLens at http://x." });
  });

  test("a dashboard that accepts the connection but never answers times out instead of hanging the agent", async () => {
    // Never resolves on its own; rejects only when the client's timeout aborts it.
    const fn = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)),
      )) as typeof fetch;
    const result = await createDevLensClient({
      baseUrl: "http://x",
      token: TOKEN,
      fetch: fn,
      timeoutMs: 50,
    }).listFailedTraces(5);
    expect(result).toEqual({ ok: false, message: "Couldn't reach DevLens at http://x." });
  });
});
