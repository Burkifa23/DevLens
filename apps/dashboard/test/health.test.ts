import { expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { prisma } from "@/lib/db";

test("health reports db state without leaking details", async () => {
  const up = await GET();
  expect(up.status).toBe(200);
  expect(await up.json()).toEqual({ ok: true, db: "up" });
  vi.spyOn(prisma, "$queryRaw").mockRejectedValueOnce(
    new Error("password authentication failed for user neondb_owner"),
  );
  const res = await GET();
  expect(res.status).toBe(503);
  const body = await res.text();
  expect(JSON.parse(body)).toEqual({ ok: false, db: "down" });
  expect(body).not.toMatch(/password|neondb/);
});

test("health is never cached", async () => {
  expect((await GET()).headers.get("cache-control")).toBe("no-store");
});
