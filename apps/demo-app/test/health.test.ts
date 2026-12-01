import { expect, test, vi } from "vitest";

// The demo's own Prisma client, replaced so this test needs no database.
const queryRaw = vi.fn();
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: queryRaw } }));
const { GET } = await import("@/app/api/health/route");

test("health reports db state without leaking details", async () => {
  queryRaw.mockResolvedValueOnce([{ "?column?": 1 }]);
  const up = await GET();
  expect(up.status).toBe(200);
  expect(await up.json()).toEqual({ ok: true, db: "up" });

  queryRaw.mockRejectedValueOnce(new Error("password authentication failed for user neondb_owner"));
  const down = await GET();
  expect(down.status).toBe(503);
  const body = await down.text();
  expect(JSON.parse(body)).toEqual({ ok: false, db: "down" });
  expect(body).not.toMatch(/password|neondb/);
  expect(down.headers.get("cache-control")).toBe("no-store");
});
