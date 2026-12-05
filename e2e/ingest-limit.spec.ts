/**
 * The ingest rate limit under a burst (Task 11 Step 1b): a project may submit 600 spans per
 * minute; the rest are rejected with 429 and not stored. Uses the separate "Load" project so the
 * burst can't affect the other tests. Prints accepted/dropped counts and batch latency, which the
 * README's "Measured" table records.
 */
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { state } from "./helpers";

const hex = (bytes: number) => randomBytes(bytes).toString("hex");

/** A realistic server span, like the demo's http spans. */
const span = (traceId: string) => ({
  id: hex(8),
  traceId,
  name: "POST /api/register",
  kind: "http",
  startTime: new Date().toISOString(),
  durationMs: 42,
  status: "ok",
  attributes: { method: "POST", path: "/api/register", httpStatus: 201 },
});

test("a burst of 700 spans in a minute: 600 accepted, 100 rejected with 429", async ({
  request,
}) => {
  const results: { status: number; ms: number }[] = [];
  for (let batch = 0; batch < 7; batch++) {
    const traceId = hex(16);
    const started = performance.now();
    const res = await request.post(`${state.dashboard}/api/ingest`, {
      headers: { "content-type": "text/plain" },
      data: JSON.stringify({
        key: state.loadSecretKey,
        spans: Array.from({ length: 100 }, () => span(traceId)),
      }),
    });
    results.push({ status: res.status(), ms: Math.round(performance.now() - started) });
  }

  expect(results.map((r) => r.status)).toEqual([202, 202, 202, 202, 202, 202, 429]);
  const accepted = results.filter((r) => r.status === 202);
  const latencies = accepted.map((r) => r.ms).sort((a, b) => a - b);
  const summary = {
    attempted: 700,
    accepted: accepted.length * 100,
    rejected: (results.length - accepted.length) * 100,
    batchLatencyMs: {
      min: latencies[0],
      median: latencies[Math.floor(latencies.length / 2)],
      max: latencies.at(-1),
    },
  };
  console.log(`ingest burst: ${JSON.stringify(summary)}`);
  test.info().annotations.push({ type: "measurement", description: JSON.stringify(summary) });
});
