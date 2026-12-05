import protobuf from "protobufjs";
import { expect, test } from "vitest";
import {
  decodeOtlpJson,
  decodeOtlpProtobuf,
  encodeExportResponse,
  OtlpDecodeError,
} from "@/lib/otlp/decode";
import proto from "@/lib/otlp/otlp-proto.json";

const TRACE_HEX = "4bf92f3577b34da6a3ce929d0e0e4736";
const SPAN_HEX = "00f067aa0ba902b7";
const hexToBase64 = (hex: string) => Buffer.from(hex, "hex").toString("base64");

/** An OTLP/JSON body as the spec shows it: hex ids, string times, AnyValue attributes. */
function jsonBody(o: { traceId?: string; spanId?: string; start?: string } = {}) {
  return JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: [{ key: "devlens.repo_root", value: { stringValue: "/srv/app" } }],
        },
        scopeSpans: [
          {
            scope: { name: "opentelemetry.instrumentation.flask" },
            spans: [
              {
                traceId: o.traceId ?? TRACE_HEX,
                spanId: o.spanId ?? SPAN_HEX,
                parentSpanId: "",
                name: "POST /register",
                kind: 2,
                startTimeUnixNano: o.start ?? "1796119200000000000",
                endTimeUnixNano: "1796119200120000000",
                attributes: [
                  { key: "http.request.method", value: { stringValue: "POST" } },
                  { key: "http.response.status_code", value: { intValue: "409" } },
                  { key: "retry", value: { boolValue: false } },
                  { key: "ratio", value: { doubleValue: 0.5 } },
                  { key: "tags", value: { arrayValue: { values: [{ stringValue: "a" }] } } },
                ],
                events: [
                  {
                    name: "exception",
                    attributes: [{ key: "exception.message", value: { stringValue: "boom" } }],
                  },
                ],
                status: { code: 2, message: "boom" },
              },
            ],
          },
        ],
      },
    ],
  });
}

const EXPECTED = {
  resourceSpans: [
    {
      resource: { "devlens.repo_root": "/srv/app" },
      spans: [
        {
          traceId: TRACE_HEX,
          spanId: SPAN_HEX,
          parentSpanId: "",
          name: "POST /register",
          kind: 2,
          startTimeUnixNano: "1796119200000000000",
          endTimeUnixNano: "1796119200120000000",
          attributes: {
            "http.request.method": "POST",
            "http.response.status_code": 409,
            retry: false,
            ratio: 0.5,
            tags: null,
          },
          events: [{ name: "exception", attributes: { "exception.message": "boom" } }],
          status: { code: 2, message: "boom" },
        },
      ],
    },
  ],
};

test("JSON with hex ids decodes to the normalized shape", () => {
  expect(decodeOtlpJson(jsonBody())).toEqual(EXPECTED);
});

test("JSON with base64 ids is converted to hex", () => {
  const decoded = decodeOtlpJson(
    jsonBody({ traceId: hexToBase64(TRACE_HEX), spanId: hexToBase64(SPAN_HEX) }),
  );
  expect(decoded.resourceSpans[0]!.spans[0]).toMatchObject({
    traceId: TRACE_HEX,
    spanId: SPAN_HEX,
  });
  expect(
    decodeOtlpJson(jsonBody({ spanId: "AAECAwQFBgc=" })).resourceSpans[0]!.spans[0]!.spanId,
  ).toBe("0001020304050607");
});

test("nanosecond times above 2^53 survive exactly, as JSON numbers or strings", () => {
  const asNumber = jsonBody().replace(
    '"startTimeUnixNano":"1796119200000000000"',
    '"startTimeUnixNano":1796119200123456789',
  );
  expect(decodeOtlpJson(asNumber).resourceSpans[0]!.spans[0]!.startTimeUnixNano).toBe(
    "1796119200123456789",
  );
  expect(
    decodeOtlpJson(jsonBody({ start: "1796119200123456789" })).resourceSpans[0]!.spans[0]!
      .startTimeUnixNano,
  ).toBe("1796119200123456789");
});

test("protobuf round trip: the same request encoded as protobuf decodes to the same result as JSON", () => {
  const root = protobuf.Root.fromJSON(proto.descriptor as protobuf.INamespace);
  const Request = root.lookupType(
    "opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest",
  );
  const json = JSON.parse(jsonBody());
  // protobufjs' fromObject wants bytes for ids and Long-compatible strings for times.
  for (const rs of json.resourceSpans)
    for (const ss of rs.scopeSpans)
      for (const s of ss.spans) {
        s.traceId = Buffer.from(s.traceId, "hex");
        s.spanId = Buffer.from(s.spanId, "hex");
        s.parentSpanId = Buffer.alloc(0);
      }
  const bytes = Request.encode(Request.fromObject(json)).finish();
  expect(decodeOtlpProtobuf(bytes)).toEqual(EXPECTED);
});

test("malformed JSON, the wrong shape, and garbage bytes throw OtlpDecodeError", () => {
  expect(() => decodeOtlpJson("{not json")).toThrow(OtlpDecodeError);
  expect(() => decodeOtlpJson('{"resourceSpans": 7}')).toThrow(OtlpDecodeError);
  expect(() => decodeOtlpProtobuf(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x0f]))).toThrow(
    OtlpDecodeError,
  );
});

test("a request with no spans decodes to no spans", () => {
  expect(decodeOtlpJson("{}")).toEqual({ resourceSpans: [] });
  expect(decodeOtlpProtobuf(new Uint8Array())).toEqual({ resourceSpans: [] });
});

test("encodeExportResponse: empty bytes when nothing was rejected, partialSuccess otherwise", () => {
  expect(encodeExportResponse(0, "")).toHaveLength(0);
  const root = protobuf.Root.fromJSON(proto.descriptor as protobuf.INamespace);
  const Response = root.lookupType(
    "opentelemetry.proto.collector.trace.v1.ExportTraceServiceResponse",
  );
  const decoded = Response.toObject(Response.decode(encodeExportResponse(3, "x")), {
    longs: Number,
  });
  expect(decoded).toEqual({ partialSuccess: { rejectedSpans: 3, errorMessage: "x" } });
});

test("decimal or exponent numbers in time and int fields don't break the whole body", () => {
  const body = jsonBody()
    .replace('"startTimeUnixNano":"1796119200000000000"', '"startTimeUnixNano":1.7961192e18')
    .replace('{"intValue":"409"}', '{"intValue":409.0}');
  const span = decodeOtlpJson(body).resourceSpans[0]!.spans[0]!;
  // Kept as text; the mapping rejects just this span.
  expect(span.startTimeUnixNano).toBe("1.7961192e18");
  expect(span.attributes["http.response.status_code"]).toBe(409);
});
