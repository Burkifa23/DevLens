#!/usr/bin/env node
/**
 * Records what a real OpenTelemetry exporter sends, as a test fixture (OpenTelemetry ingest,
 * Task 5). Usage: `node scripts/otlp-capture.mjs <out-file> [port=4318]`, then point an app's
 * exporter at http://127.0.0.1:<port> (OTEL_EXPORTER_OTLP_ENDPOINT) and exercise it.
 *
 * Every POST /v1/traces body is appended to <out-file> as it arrives and answered 200 with an
 * empty body. Appending is safe for protobuf: concatenated ExportTraceServiceRequest messages
 * decode as one request with all their resourceSpans. The script exits 3 s after the last request.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const [out, port = "4318"] = process.argv.slice(2);
if (!out) {
  console.error("usage: node scripts/otlp-capture.mjs <out-file> [port]");
  process.exit(1);
}
writeFileSync(out, new Uint8Array());
let idle;
let requests = 0;
const server = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/v1/traces") {
      appendFileSync(out, Buffer.concat(chunks));
      requests++;
      console.log(
        `captured request ${requests} (${req.headers["content-type"]}, ${Buffer.concat(chunks).length} bytes)`,
      );
    }
    res.writeHead(200, { "content-type": req.headers["content-type"] ?? "application/x-protobuf" });
    res.end();
    clearTimeout(idle);
    idle = setTimeout(() => server.close(() => process.exit(0)), 3000);
  });
});
server.listen(Number(port), "127.0.0.1", () =>
  console.log(`listening on http://127.0.0.1:${port}, writing ${out}`),
);
