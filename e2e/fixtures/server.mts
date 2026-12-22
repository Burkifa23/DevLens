/**
 * Fixtures for the cross-origin tests: a page on :3102 and an API on :3103.
 * - `/allow`: the preflight allows `traceparent`, so the request goes through.
 * - `/deny`: the preflight omits it, so the browser blocks the request.
 * - `/plain`: called through an origin the SDK did not approve, so it must arrive without
 *   `traceparent`.
 * - `/__log`: every request the API received.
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
