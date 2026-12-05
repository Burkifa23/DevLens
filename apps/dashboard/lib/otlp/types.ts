/**
 * The normalized OpenTelemetry (OTLP) trace request that both decoders produce (`decode.ts`) and
 * the mapping reads (`map.ts`). OTLP arrives as JSON or as protobuf, with ids as hex, base64 or
 * bytes and times as numbers or strings; normalizing once means the mapping handles one shape.
 *
 * - Ids are lowercase hex; "" means "none" (a root span has no parent).
 * - Times are nanoseconds since the epoch, as decimal strings: they don't fit in a JS number.
 * - Attribute values are flattened to string, number, boolean or null (arrays and maps → null,
 *   which the mapping ignores).
 */

/** A flattened OTLP `AnyValue`. */
export type OtlpValue = string | number | boolean | null;

/** OTLP attributes as a plain object: key → value. */
export type OtlpAttributes = Record<string, OtlpValue>;

/** A span event; the one DevLens reads is "exception". */
export type OtlpEvent = { name: string; attributes: OtlpAttributes };

/** One OTLP span. */
export type OtlpSpan = {
  traceId: string;
  spanId: string;
  parentSpanId: string;
  name: string;
  /** OTLP SpanKind: 0 unspecified, 1 internal, 2 server, 3 client, 4 producer, 5 consumer. */
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: OtlpAttributes;
  events: OtlpEvent[];
  /** OTLP status: code 0 unset, 1 ok, 2 error. */
  status: { code: number; message: string };
};

/**
 * An OTLP `ExportTraceServiceRequest`: spans grouped by the resource (service) that produced them.
 */
export type OtlpTracesRequest = {
  resourceSpans: { resource: OtlpAttributes; spans: OtlpSpan[] }[];
};
