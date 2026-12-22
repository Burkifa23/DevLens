import { sanitizeSpan } from "@devlenshq/shared";
import { prisma } from "@/lib/db";
import { findProjectByKey, MAX_BODY_BYTES, readBodyBytes, toRow } from "@/lib/ingest";
import {
  decodeOtlpJson,
  decodeOtlpProtobuf,
  encodeExportResponse,
  OtlpDecodeError,
} from "@/lib/otlp/decode";
import { mapOtlpRequest } from "@/lib/otlp/map";
import type { OtlpTracesRequest } from "@/lib/otlp/types";
import { gunzipSync } from "node:zlib";
import { allowSpans, SPANS_PER_MINUTE } from "@/lib/rate-limit";

/** A JSON error or status response; OTLP exporters only read the status code of a failure. */
function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * `POST /api/otlp/v1/traces`: traces from any OpenTelemetry SDK.
 *
 * Checks run cheapest first, like `/api/ingest`, and share its rate limit.
 * - Public keys are refused: OTLP comes from servers.
 * - More spans than a minute's budget gets a 413, because a retry could never succeed.
 * - Spans that can't be mapped without guessing are reported in `partialSuccess`, not stored.
 */
export async function handleOtlpIngest(req: Request): Promise<Response> {
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const protobuf = contentType === "application/x-protobuf";
  if (!protobuf && contentType !== "application/json") {
    return json(415, { error: "Send OTLP as application/json or application/x-protobuf" });
  }
  const encoding = (req.headers.get("content-encoding") ?? "identity").trim().toLowerCase();
  if (encoding !== "identity" && encoding !== "gzip") {
    return json(415, { error: "Only gzip compression is supported" });
  }

  const received = await readBodyBytes(req, MAX_BODY_BYTES);
  if (received === null) return json(413, { error: "Body too large (max 1 MiB)" });
  let bytes: Uint8Array = received;
  if (encoding === "gzip") {
    try {
      // The 1 MiB limit applies after decompression too, so a small "zip bomb" can't expand in
      // memory.
      bytes = gunzipSync(received, { maxOutputLength: MAX_BODY_BYTES });
    } catch (err) {
      if (err instanceof RangeError)
        return json(413, { error: "Body too large once decompressed (max 1 MiB)" });
      return json(400, { error: "The body is not valid gzip" });
    }
  }

  const key = req.headers.get("x-devlens-key") ?? "";
  const project = key ? await findProjectByKey(key) : null;
  if (!project) return json(401, { error: "Missing or unknown x-devlens-key" });
  if (project.source !== "server-secret")
    return json(403, { error: "Use the project's secret key (sk_…) for OpenTelemetry traces" });

  let request: OtlpTracesRequest;
  try {
    request = protobuf
      ? decodeOtlpProtobuf(bytes)
      : decodeOtlpJson(new TextDecoder().decode(bytes));
  } catch (err) {
    if (err instanceof OtlpDecodeError) return json(400, { error: err.message });
    throw err;
  }

  // Count spans before mapping, so a batch of unmappable ones still uses up the budget.
  const decoded = request.resourceSpans.reduce((sum, r) => sum + r.spans.length, 0);
  // A batch bigger than a whole minute's budget would get 429 on every retry; say so once instead.
  if (decoded > SPANS_PER_MINUTE) {
    return json(413, {
      error: `Too many spans in one request (max ${SPANS_PER_MINUTE}); lower OTEL_BSP_MAX_EXPORT_BATCH_SIZE`,
    });
  }
  if (!allowSpans(project.projectId, decoded)) {
    return json(
      429,
      { error: "Rate limit exceeded (600 spans per minute)" },
      { "retry-after": "60" },
    );
  }

  const { spans, rejected } = mapOtlpRequest(request);
  if (spans.length > 0) {
    const rows = spans.map((s) => toRow(sanitizeSpan(s), project.projectId, project.source));
    await prisma.span.createMany({ data: rows, skipDuplicates: true });
  }

  const message =
    rejected > 0
      ? `${rejected} span${rejected === 1 ? "" : "s"} could not be read (invalid ids, times or names) and were dropped`
      : "";
  if (protobuf) {
    const body = encodeExportResponse(rejected, message);
    return new Response(Buffer.from(body), {
      status: 200,
      headers: { "content-type": "application/x-protobuf" },
    });
  }
  return json(
    200,
    rejected > 0 ? { partialSuccess: { rejectedSpans: rejected, errorMessage: message } } : {},
  );
}
