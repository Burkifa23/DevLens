#!/usr/bin/env node
/**
 * Regenerates apps/dashboard/lib/otlp/otlp-proto.json, the protobuf descriptor the OTLP endpoint
 * decodes requests with (OpenTelemetry ingest, Task 3). Run with `node
 * scripts/generate-otlp-proto.mjs`.
 *
 * It downloads the four .proto files the trace export needs from open-telemetry/opentelemetry-proto
 * at a pinned tag, loads them with protobufjs, and writes the result as JSON. The JSON is
 * committed, so neither the build nor the running dashboard ever fetches anything.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const TAG = "v1.5.0";
const FILES = [
  "opentelemetry/proto/common/v1/common.proto",
  "opentelemetry/proto/resource/v1/resource.proto",
  "opentelemetry/proto/trace/v1/trace.proto",
  "opentelemetry/proto/collector/trace/v1/trace_service.proto",
];
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "apps/dashboard/lib/otlp/otlp-proto.json");
// protobufjs is a dashboard dependency; resolve it from there.
const protobuf = createRequire(path.join(root, "apps/dashboard/package.json"))("protobufjs");

const dir = mkdtempSync(path.join(tmpdir(), "otlp-proto-"));
try {
  for (const file of FILES) {
    const url = `https://raw.githubusercontent.com/open-telemetry/opentelemetry-proto/${TAG}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), await res.text());
  }
  const pbRoot = new protobuf.Root();
  pbRoot.resolvePath = (_origin, target) =>
    path.isAbsolute(target) ? target : path.join(dir, target);
  await pbRoot.load(
    FILES.map((f) => path.join(dir, f)),
    { keepCase: false },
  );
  pbRoot.resolveAll();
  writeFileSync(out, JSON.stringify({ tag: TAG, descriptor: pbRoot.toJSON() }) + "\n");
  console.log(`wrote ${path.relative(root, out)} from opentelemetry-proto ${TAG}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
