import "@/lib/devlens";
import { withDevLens } from "@devlenshq/sdk-node";
import { generateReport } from "@/services/report";

// AsyncLocalStorage, which links spans to their request, needs the Node runtime, not Edge.
export const runtime = "nodejs";

/**
 * `POST /api/report` → always fails with a 500 (intentional bug in services/report.ts).
 * The TypeError is not caught: `withDevLens` marks the http span `error`, records the
 * message and the source frame from the stack, and rethrows it unchanged.
 */
export const POST = withDevLens("POST /api/report", async () => Response.json(generateReport()));
