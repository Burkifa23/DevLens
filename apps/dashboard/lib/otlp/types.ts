/**
 * The normalized OTLP request that `decode.ts` produces and `map.ts` reads.
 * - Ids are lowercase hex; "" means none.
 * - Times are nanoseconds as decimal strings: they don't fit in a JS number.
 * - Arrays and maps in attributes become null, which the mapping ignores.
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
