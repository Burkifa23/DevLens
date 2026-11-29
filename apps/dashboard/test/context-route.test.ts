import { describe, expect, test, vi } from "vitest";
import type { StoredSpan } from "@devlens/shared";
import { auth } from "@/auth";
import { GET } from "@/app/api/projects/[projectId]/traces/[traceId]/context/route";
import { prisma } from "@/lib/db";
import { buildContext } from "@/lib/context";
import { createProject } from "@/lib/projects";
import { networkFailTrace, registrationTrace } from "./fixtures/traces";

// The route checks the session with auth(); tests decide who is "signed in".
vi.mock("@/auth", () => ({ auth: vi.fn() }));
const asUser = (id: string | null) =>
  vi.mocked(auth as unknown as () => Promise<unknown>).mockResolvedValue(id ? { user: { id } } : null);

const REPO = "https://github.com/team/DevLens";
const traceId = registrationTrace[0].traceId;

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

/** Two users, A owning a project that holds the registration trace plus decoys. */
async function setup() {
  const userA = (await prisma.user.create({ data: { email: "a@test.dev", passwordHash: "x" } })).id;
  const userB = (await prisma.user.create({ data: { email: "b@test.dev", passwordHash: "x" } })).id;
  const { project: ownedProject } = await createProject(userA, "Demo", [], REPO);
  const { project: otherProject } = await createProject(userB, "Other", []);
  // Decoys, so ID validation can't be global: a span in another trace of the same project...
  const otherTraceSpan = { ...networkFailTrace[0], id: "00000000000000b1", traceId: "1".repeat(32) };
  // ...and a span in another user's project.
  const otherProjectSpan = { ...registrationTrace[0], id: "00000000000000b2" };
  await seedSpans(ownedProject.id, [...registrationTrace, otherTraceSpan]);
  await seedSpans(otherProject.id, [otherProjectSpan]);
  return { userA, userB, ownedProject, otherTraceSpan, otherProjectSpan };
}

const req = (query: { spans?: string } = {}) =>
  new Request(`http://localhost/api/context${query.spans === undefined ? "" : `?spans=${query.spans}`}`);
const params = (projectId: string, trace: string) => ({ params: Promise.resolve({ projectId, traceId: trace }) });

describe("context route", () => {
  // The plan's Task 10 tests, with the helpers they assume.
  test("context route enforces ownership", async () => {
    const { userA, userB, ownedProject } = await setup();
    const projectA = ownedProject.id;
    asUser(userA); expect((await GET(req(), params(projectA, traceId))).status).toBe(200);
    asUser(userB); expect((await GET(req(), params(projectA, traceId))).status).toBe(404);
    asUser(null);  expect((await GET(req(), params(projectA, traceId))).status).toBe(401);
  });

  test("context selection cannot escape the authorized trace", async () => {
    const { userA, ownedProject, otherTraceSpan, otherProjectSpan } = await setup();
    const projectA = ownedProject.id;
    asUser(userA);
    for (const spans of ["", "bad-id", otherTraceSpan.id, otherProjectSpan.id])
      expect((await GET(req({ spans }), params(projectA, traceId))).status).toBe(400);
    const res = await GET(req({ spans: registrationTrace.at(-1)!.id }), params(projectA, traceId));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const c = await res.json();
    expect(c).toEqual(buildContext(registrationTrace, [registrationTrace.at(-1)!.id], ownedProject.repoUrl));
    expect(c.spans).toHaveLength(1);
  });

  // Extra cases from the route contract.
  test("every response is private and no-store, and unknown traces are 404", async () => {
    const { userA, ownedProject } = await setup();
    asUser(null);
    expect((await GET(req(), params(ownedProject.id, traceId))).headers.get("cache-control")).toBe("private, no-store");
    asUser(userA);
    const missing = await GET(req(), params(ownedProject.id, "2".repeat(32)));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("private, no-store");
    expect((await GET(req(), params(ownedProject.id, "not-a-trace"))).status).toBe(404);
  });

  test("a selection with more than 500 ids is rejected", async () => {
    const { userA, ownedProject } = await setup();
    asUser(userA);
    const tooMany = Array.from({ length: 501 }, (_, i) => (i + 1).toString(16).padStart(16, "0")).join(",");
    expect((await GET(req({ spans: tooMany }), params(ownedProject.id, traceId))).status).toBe(400);
  });

  test("no CORS headers, so other sites can't read the export", async () => {
    const { userA, ownedProject } = await setup();
    asUser(userA);
    const res = await GET(req(), params(ownedProject.id, traceId));
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});
