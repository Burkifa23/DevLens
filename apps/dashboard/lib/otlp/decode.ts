import protobuf from "protobufjs";
import proto from "@/lib/otlp/otlp-proto.json";
import type { OtlpAttributes, OtlpSpan, OtlpTracesRequest, OtlpValue } from "@/lib/otlp/types";

/**
 * Decodes OTLP trace requests, JSON or protobuf, into one shape (`OtlpTracesRequest`).
 *
 * The protobuf schema is vendored in `otlp-proto.json` (see scripts/generate-otlp-proto.mjs).
 */

/** Thrown for a body that isn't a valid OTLP request; the endpoint answers 400. */
export class OtlpDecodeError extends Error {}

let root: protobuf.Root | undefined;
/** The protobuf types, built once from the vendored descriptor. */
function types() {
  root ??= protobuf.Root.fromJSON(proto.descriptor as protobuf.INamespace);
  return {
    Request: root.lookupType("opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest"),
    Response: root.lookupType("opentelemetry.proto.collector.trace.v1.ExportTraceServiceResponse"),
  };
}

const SPAN_KINDS: Record<string, number> = {
  SPAN_KIND_UNSPECIFIED: 0,
  SPAN_KIND_INTERNAL: 1,
  SPAN_KIND_SERVER: 2,
  SPAN_KIND_CLIENT: 3,
  SPAN_KIND_PRODUCER: 4,
  SPAN_KIND_CONSUMER: 5,
};
const STATUS_CODES: Record<string, number> = {
  STATUS_CODE_UNSET: 0,
  STATUS_CODE_OK: 1,
  STATUS_CODE_ERROR: 2,
};

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * An id as lowercase hex. OTLP/JSON specifies hex, but some producers send base64, and protobufjs
 * gives bytes. Anything else passes through for the mapping to reject.
 */
function id(v: unknown, bytes: 16 | 8): string {
  if (v instanceof Uint8Array || Array.isArray(v))
    return Buffer.from(v as number[]).toString("hex");
  if (typeof v !== "string") return "";
  if (v === "") return "";
  if (v.length === bytes * 2 && /^[0-9a-f]+$/i.test(v)) return v.toLowerCase();
  if (v.length === Math.ceil(bytes / 3) * 4) {
    const decoded = Buffer.from(v, "base64");
    if (decoded.length === bytes) return decoded.toString("hex");
  }
  return v;
}

/** A nanosecond time as a decimal string (numbers were turned into strings before JSON.parse). */
const nanos = (v: unknown): string =>
  typeof v === "string" || typeof v === "number" ? String(v) : "0";

/**
 * An OTLP AnyValue flattened: string, boolean, number (int64 beyond 2^53 stays a string), or null.
 */
function anyValue(v: unknown): OtlpValue {
  if (!isObject(v)) return null;
  if (typeof v.stringValue === "string") return v.stringValue;
  if (typeof v.boolValue === "boolean") return v.boolValue;
  if (v.intValue !== undefined) {
    const n = Number(v.intValue);
    return Number.isSafeInteger(n) ? n : String(v.intValue);
  }
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  return null; // arrays, maps and bytes: never needed by the mapping
}

function attributes(v: unknown): OtlpAttributes {
  const out: OtlpAttributes = {};
  for (const kv of list(v))
    if (isObject(kv) && typeof kv.key === "string") out[kv.key] = anyValue(kv.value);
  return out;
}

const enumValue = (v: unknown, names: Record<string, number>): number =>
  typeof v === "number" ? v : typeof v === "string" ? (names[v] ?? 0) : 0;

function span(s: Raw): OtlpSpan {
  const status = isObject(s.status) ? s.status : {};
  return {
    traceId: id(s.traceId, 16),
    spanId: id(s.spanId, 8),
    parentSpanId: id(s.parentSpanId, 8),
    name: typeof s.name === "string" ? s.name : "",
    kind: enumValue(s.kind, SPAN_KINDS),
    startTimeUnixNano: nanos(s.startTimeUnixNano),
    endTimeUnixNano: nanos(s.endTimeUnixNano),
    attributes: attributes(s.attributes),
    events: list(s.events)
      .filter(isObject)
      .map((e) => ({
        name: typeof e.name === "string" ? e.name : "",
        attributes: attributes(e.attributes),
      })),
    status: {
      code: enumValue(status.code, STATUS_CODES),
      message: typeof status.message === "string" ? status.message : "",
    },
  };
}

/** The shared walk over the decoded message (camelCase field names in both encodings). */
function normalize(message: unknown): OtlpTracesRequest {
  if (!isObject(message)) throw new OtlpDecodeError("The body is not an OTLP traces request");
  if (message.resourceSpans !== undefined && !Array.isArray(message.resourceSpans)) {
    throw new OtlpDecodeError("resourceSpans must be a list");
  }
  return {
    resourceSpans: list(message.resourceSpans)
      .filter(isObject)
      .map((rs) => ({
        resource: attributes(isObject(rs.resource) ? rs.resource.attributes : undefined),
        // `instrumentationLibrarySpans` is the pre-1.0 name some old exporters still send.
        spans: [...list(rs.scopeSpans), ...list(rs.instrumentationLibrarySpans)]
          .filter(isObject)
          .flatMap((ss) => list(ss.spans).filter(isObject).map(span)),
      })),
  };
}

/**
 * Decodes an OTLP/JSON body. Times and int64 values above 2^53 would lose precision in
 * `JSON.parse`, so number literals in those fields are turned into strings in the raw text first.
 */
export function decodeOtlpJson(text: string): OtlpTracesRequest {
  const safe = text.replace(
    /("(?:startTimeUnixNano|endTimeUnixNano|timeUnixNano|intValue)"\s*:\s*)(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    '$1"$2"',
  );
  let message: unknown;
  try {
    message = JSON.parse(safe);
  } catch {
    throw new OtlpDecodeError("The body is not valid JSON");
  }
  return normalize(message);
}

/** Decodes an OTLP/protobuf body (`ExportTraceServiceRequest`). */
export function decodeOtlpProtobuf(bytes: Uint8Array): OtlpTracesRequest {
  const { Request } = types();
  let message: Raw;
  try {
    message = Request.toObject(Request.decode(bytes), {
      longs: String,
      enums: Number,
      bytes: Array,
    });
  } catch {
    throw new OtlpDecodeError("The body is not a valid OTLP protobuf message");
  }
  return normalize(message);
}

/**
 * The protobuf `ExportTraceServiceResponse` for a protobuf request: empty (zero bytes) when every
 * span was accepted, `partialSuccess { rejectedSpans, errorMessage }` otherwise, as OTLP specifies.
 */
export function encodeExportResponse(rejected: number, message: string): Uint8Array {
  if (rejected === 0 && message === "") return new Uint8Array();
  const { Response } = types();
  return Response.encode(
    Response.fromObject({ partialSuccess: { rejectedSpans: rejected, errorMessage: message } }),
  ).finish();
}
