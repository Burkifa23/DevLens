/**
 * The same request handler with and without DevLens. Delivery is stubbed, so this measures the
 * SDK's own work. Run with `pnpm --filter @devlenshq/sdk-node bench`.
 */
import { bench, describe } from "vitest";
import { configure, span, withDevLens } from "./index.ts";

configure({
  endpoint: "http://ingest.test/api/ingest",
  secretKey: "sk_bench",
  fetch: (async () => new Response(null, { status: 202 })) as typeof fetch,
});

/** A handler shaped like the demo's: one service call, then a JSON response. */
const service = async () => ({ id: 1 });
const plain = async () => Response.json(await service(), { status: 201 });
const traced = withDevLens("POST /api/register", async () =>
  Response.json(await span("RegistrationService.registerUser", service), { status: 201 }),
);
const req = () => new Request("http://demo.test/api/register", { method: "POST" });

describe("one request", () => {
  bench("without DevLens", async () => {
    await plain();
  });
  bench("with DevLens (http + function span)", async () => {
    await traced(req(), undefined);
  });
});
