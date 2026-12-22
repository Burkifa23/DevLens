// OpenTelemetry traces from any backend. The logic is in lib/otlp/.
import { handleOtlpIngest } from "@/lib/otlp/ingest";

export const runtime = "nodejs";

export function POST(req: Request): Promise<Response> {
  return handleOtlpIngest(req);
}
