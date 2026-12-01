/**
 * Test-only fixtures for the cross-origin e2e cases (Task 11 Step 1b). Not part of DevLens.
 *
 * - http://localhost:3102 serves a page running the real browser SDK (page.ts, bundled here).
 * - http://localhost:3103 is an API on another origin, approved in the SDK's traceOrigins:
 *     /allow  preflight allows `traceparent`  → the request goes through, header included
 *     /deny   preflight omits `traceparent`   → the browser blocks the request
 *     /plain  simple GET, no preflight        → called via http://127.0.0.1:3103, an origin the
 *             SDK did NOT approve, so it must arrive without `traceparent`
 * - GET http://localhost:3103/__log lists every request the API received (method, path, host,
 *   traceparent, x-demo), so tests can see exactly what the browser sent.
 */
import { createServer } from "node:http";
import path from "node:path";
import { build } from "esbuild";

const APP = "http://localhost:3102";
const { DEVLENS_ENDPOINT, DEVLENS_PUBLIC_KEY } = process.env;

const bundle = await build({
  entryPoints: [path.join(import.meta.dirname, "page.ts")],
  bundle: true,
  format: "iife",
  write: false,
  logLevel: "error",
});
const sdkJs = bundle.outputFiles[0]!.text;

const page = `<!doctype html><meta charset="utf-8"><title>DevLens cross-origin fixture</title>
<script>window.__DEVLENS__ = ${JSON.stringify({ endpoint: DEVLENS_ENDPOINT, publicKey: DEVLENS_PUBLIC_KEY, approvedApi: "http://localhost:3103" })}</script>
<script src="/sdk.js"></script><h1>Cross-origin fixture</h1>`;

createServer((req, res) => {
  if (req.url === "/sdk.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(sdkJs);
  res.writeHead(200, { "content-type": "text/html" }).end(page);
}).listen(3102);

const log: { method: string; path: string; host: string; traceparent?: string; xDemo?: string }[] = [];
const allowHeaders: Record<string, string> = { "/allow": "traceparent, x-demo", "/deny": "x-demo" };

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://fixture");
  if (url.pathname === "/__log") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(log));
  log.push({
    method: req.method ?? "",
    path: url.pathname,
    host: req.headers.host ?? "",
    traceparent: req.headers.traceparent as string | undefined,
    xDemo: req.headers["x-demo"] as string | undefined,
  });
  const cors = { "access-control-allow-origin": APP };
  if (req.method === "OPTIONS") {
    return res
      .writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": allowHeaders[url.pathname] ?? "" })
      .end();
  }
  res.writeHead(200, { ...cors, "content-type": "application/json" }).end('{"ok":true}');
}).listen(3103);

console.error("cross-origin fixtures on :3102 (page) and :3103 (API)");
