import { describe, expect, test } from "vitest";
import type { StoredSpan } from "@devlenshq/shared";
import { GET as listGET } from "@/app/api/v1/traces/route";
import { GET as contextGET } from "@/app/api/v1/traces/[traceId]/context/route";
import { buildContext, contextMarkdown } from "@/lib/context";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { AGENT_REQUESTS_PER_MINUTE, allowAgentRequest } from "@/lib/rate-limit";
import { createReadToken } from "@/lib/read-token";
import { okTrace, registrationTrace } from "./fixtures/traces";

const REPO = "https://github.com/team/DevLens";
const traceId = registrationTrace[0]!.traceId;

/** Stores spans the way ingest does (Task 4), so getTraceSpans (Task 8) can read them back. */
async function seedSpans(projectId: string, spans: StoredSpan[]) {
  await prisma.span.createMany({
    data: spans.map(({ source, startTime, ...span }) => ({
      ...span,
      projectId,
      startTime: new Date(startTime),
      sourceFile: source?.file,
      sourceLine: source?.line,
    })),
  });
}

/**
 * Project A (failing registration trace + an ok trace) and project B (a different failing trace),
 * each with a token.
 */
async function setup() {
  const owner = (await prisma.user.create({ data: { email: "a@test.dev", passwordHash: "x" } })).id;
  const { project: a } = await createProject(owner, "A", [], REPO);
  const { project: b } = await createProject(owner, "B", []);
  const okInOtherTrace = okTrace.map((s) => ({
    ...s,
    id: `b${s.id.slice(1)}`,
    traceId: "2".repeat(32),
  }));
  const bTrace = registrationTrace.map((s) => ({
    ...s,
    id: `c${s.id.slice(1)}`,
    traceId: "3".repeat(32),
  }));
  await seedSpans(a.id, [...registrationTrace, ...okInOtherTrace]);
  await seedSpans(b.id, bTrace);
  return {
    a,
    b,
    tokenA: (await createReadToken(owner, a.id))!,
    tokenB: (await createReadToken(owner, b.id))!,
    bTraceId: bTrace[0]!.traceId,
  };
}

const listReq = (token: string | null, query = "") =>
  new Request(`http://localhost/api/v1/traces${query}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const ctxReq = (token: string | null, query = "") =>
  new Request(`http://localhost/api/v1/traces/x/context${query}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const params = (trace: string) => ({ params: Promise.resolve({ traceId: trace }) });

describe("agent API", () => {
  test("lists only this project's failing traces, newest first", async () => {
    const { a, tokenA } = await setup();
    const res = await listGET(listReq(tokenA, "?errors=1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.projectId).toBe(a.id);
    expect(body.traces.map((t: { traceId: string }) => t.traceId)).toEqual([traceId]);
    const all = await (await listGET(listReq(tokenA))).json();
    expect(all.traces).toHaveLength(2); // the ok trace too, and nothing from project B
  });

  test("limit is clamped to 1-20", async () => {
    const { tokenA } = await setup();
    expect((await (await listGET(listReq(tokenA, "?limit=1"))).json()).traces).toHaveLength(1);
    expect((await listGET(listReq(tokenA, "?limit=abc"))).status).toBe(200);
  });

  test("no or bad token → 401 JSON with no-store and no CORS", async () => {
    await setup();
    for (const res of [
      await listGET(listReq(null)),
      await listGET(listReq("rt_" + "0".repeat(32))),
      await contextGET(ctxReq(null), params(traceId)),
    ]) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      expect(await res.json()).toEqual({ error: expect.any(String) });
    }
  });

  test("another project's trace is 404", async () => {
    const { tokenA, bTraceId } = await setup();
    expect((await contextGET(ctxReq(tokenA), params(bTraceId))).status).toBe(404);
    expect((await contextGET(ctxReq(tokenA), params("not-a-trace"))).status).toBe(404);
  });

  test("context matches the session route for json and markdown", async () => {
    const { tokenA } = await setup();
    const json = await contextGET(ctxReq(tokenA), params(traceId));
    expect(json.status).toBe(200);
    expect(await json.json()).toEqual(buildContext(registrationTrace, undefined, REPO));
    const md = await contextGET(ctxReq(tokenA, "?format=markdown"), params(traceId));
    expect(md.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(await md.text()).toBe(contextMarkdown(buildContext(registrationTrace, undefined, REPO)));
  });

  test("context responses carry the trace's dashboard path, so agents can link to it", async () => {
    const { a, tokenA } = await setup();
    for (const q of ["", "?format=markdown"]) {
      const res = await contextGET(ctxReq(tokenA, q), params(traceId));
      expect(res.headers.get("x-devlens-trace-path")).toBe(`/projects/${a.id}/traces/${traceId}`);
    }
  });

  test("bad spans or format → 400", async () => {
    const { tokenA } = await setup();
    for (const q of ["?spans=", "?spans=bad", "?format=xml", `?spans=${"c".repeat(16)}`])
      expect((await contextGET(ctxReq(tokenA, q), params(traceId))).status).toBe(400);
  });

  test("61st request in a minute → 429 with Retry-After", async () => {
    const { a, tokenA } = await setup();
    for (let i = 0; i < AGENT_REQUESTS_PER_MINUTE; i++) allowAgentRequest(a.id);
    const res = await listGET(listReq(tokenA));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
