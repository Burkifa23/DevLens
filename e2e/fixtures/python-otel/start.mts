/**
 * Starts the Python fixture for e2e/otlp.spec.ts on http://localhost:3104 (OpenTelemetry ingest,
 * Task 6). Run by playwright.config.ts only when DEVLENS_E2E_PYTHON=1.
 *
 * 1. Bundles page.ts with the real browser SDK into static/sdk.js, and writes static/config.js
 *    (the dashboard's ingest URL and public key).
 * 2. Creates .venv and installs requirements.txt the first time (needs Python 3.12+ on PATH).
 * 3. Runs Flask under `opentelemetry-instrument`, exporting OTLP/protobuf to the dashboard's
 *    /api/otlp/v1/traces with the project's secret key.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const dir = import.meta.dirname;
const { DEVLENS_DASHBOARD, DEVLENS_PUBLIC_KEY, DEVLENS_SECRET_KEY } = process.env;
if (!DEVLENS_DASHBOARD || !DEVLENS_PUBLIC_KEY || !DEVLENS_SECRET_KEY) throw new Error("start.mts needs DEVLENS_DASHBOARD, DEVLENS_PUBLIC_KEY and DEVLENS_SECRET_KEY");

const bundle = await build({ entryPoints: [path.join(dir, "page.ts")], bundle: true, format: "iife", write: false, logLevel: "error" });
writeFileSync(path.join(dir, "static", "sdk.js"), bundle.outputFiles[0]!.text);
writeFileSync(
  path.join(dir, "static", "config.js"),
  `window.__DEVLENS__ = ${JSON.stringify({ endpoint: `${DEVLENS_DASHBOARD}/api/ingest`, publicKey: DEVLENS_PUBLIC_KEY })};\n`,
);

const venv = path.join(dir, ".venv");
if (!existsSync(path.join(venv, "bin", "opentelemetry-instrument"))) {
  execFileSync("python3", ["-m", "venv", venv], { stdio: "inherit" });
  execFileSync(path.join(venv, "bin", "pip"), ["install", "-q", "-r", path.join(dir, "requirements.txt")], { stdio: "inherit" });
}

const child = spawn(
  path.join(venv, "bin", "opentelemetry-instrument"),
  [path.join(venv, "bin", "flask"), "--app", "app", "run", "--port", "3104"],
  {
    cwd: dir,
    stdio: "inherit",
    env: {
      ...process.env,
      OTEL_SERVICE_NAME: "python-fixture",
      OTEL_TRACES_EXPORTER: "otlp",
      OTEL_METRICS_EXPORTER: "none",
      OTEL_LOGS_EXPORTER: "none",
      OTEL_EXPORTER_OTLP_TRACES_PROTOCOL: "http/protobuf",
      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: `${DEVLENS_DASHBOARD}/api/otlp/v1/traces`,
      OTEL_EXPORTER_OTLP_TRACES_HEADERS: `x-devlens-key=${DEVLENS_SECRET_KEY}`,
      OTEL_BSP_SCHEDULE_DELAY: "200",
      OTEL_RESOURCE_ATTRIBUTES: `devlens.repo_root=${dir}`,
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
