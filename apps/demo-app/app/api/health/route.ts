import { prisma } from "@/lib/db";

export const runtime = "nodejs";
// Always run the check: a cached "up" would hide an outage from Railway and the uptime monitor.
export const dynamic = "force-dynamic";

/**
 * Whether the demo app is running and can reach its database: 200 or 503.
 *
 * The body never includes error text, which could name the database host. Not traced, so health
 * checks never become spans.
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
