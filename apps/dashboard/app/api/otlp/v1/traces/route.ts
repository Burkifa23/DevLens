// POST /api/otlp/v1/traces — OpenTelemetry (OTLP/HTTP) traces from any backend language. All
// logic and its tests live in lib/otlp/. Not covered by proxy.ts: exporters authenticate with the
// project's secret key in the x-devlens-key header, not a login session.
import { handleOtlpIngest } from "@/lib/otlp/ingest";

export const runtime = "nodejs";

export function POST(req: Request): Promise<Response> {
  return handleOtlpIngest(req);
}
