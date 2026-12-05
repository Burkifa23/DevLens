import { prisma } from "@/lib/db";

export const runtime = "nodejs";
// Always run the check: a cached "up" would hide an outage from Railway and the uptime monitor.
export const dynamic = "force-dynamic";

/**
 * `GET /api/health` (Task 11): is the demo app running and can it reach its database?
 * Railway's deploy health check and the uptime monitor call it.
 *
 * Runs `SELECT 1`: `200 { ok: true, db: "up" }` or `503 { ok: false, db: "down" }`.
 * The body never includes error text, versions or settings. A database error can contain the
 * host or user name, and this URL is public.
 *
 * Not wrapped in `withDevLens`, and `$queryRaw` isn't a model query, so the frequent health
 * pings never become DevLens spans.
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, db: "up" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { ok: false, db: "down" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
