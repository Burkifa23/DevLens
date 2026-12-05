/**
 * End-to-end tests (Task 11): both real apps, built and started, driven by a real browser.
 * Run with `pnpm e2e`, which first runs e2e/prepare.ts (clean test database, login, demo keys).
 *
 * The apps run as production builds (`next build` + `next start`), the way Railway runs them,
 * on ports 3100 (dashboard) and 3101 (demo), against the dashboard's *_test database.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const STATE = "e2e/.state.json";
if (!existsSync(STATE))
  throw new Error(`${STATE} is missing: run the e2e tests with \`pnpm e2e\`, which prepares it.`);
const state = JSON.parse(readFileSync(STATE, "utf8"));

// The pnpm that launched us (also works when pnpm isn't on PATH, e.g. run through npx).
const pnpm = process.env.npm_execpath ? `node "${process.env.npm_execpath}"` : "pnpm";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1, // the tests share one database
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: [
    {
      command: `${pnpm} --filter dashboard build && ${pnpm} --filter dashboard exec next start -p 3100`,
      url: `${state.dashboard}/api/health`,
      timeout: 300_000,
      reuseExistingServer: false,
      env: {
        NODE_OPTIONS: "--enable-source-maps", // as in production (docs/architecture.md, 6b)
        // Account emails go to a folder the tests read, never to Resend; links point at this server.
        EMAIL_OUTBOX_DIR: path.resolve("e2e", ".email-outbox"),
        APP_URL: state.dashboard,
        RESEND_API_KEY: "",
        // The e2e suite expects GitHub login to be hidden, even if your own apps/dashboard/.env
        // configures an OAuth app (Next.js would load it, and only the environment overrides it).
        AUTH_GITHUB_ID: "",
        AUTH_GITHUB_SECRET: "",
        DIRECT_URL: state.databaseUrl,
        DATABASE_URL: state.databaseUrl.replace("sslmode=require", "sslmode=verify-full"),
      },
    },
    {
      command: `${pnpm} --filter demo-app build && ${pnpm} --filter demo-app exec next start -p 3101`,
      url: `${state.demo}/api/health`,
      timeout: 300_000,
      reuseExistingServer: false,
      // NEXT_PUBLIC_* values are baked into the browser code at build time, so they're set for the build too.
      env: {
        // Without source maps, a production build's stack frames (and so span sources) point at
        // compiled .next/server chunks instead of the .ts file and line. Production sets this too.
        NODE_OPTIONS: "--enable-source-maps",
        NEXT_PUBLIC_DEVLENS_ENDPOINT: `${state.dashboard}/api/ingest`,
        NEXT_PUBLIC_DEVLENS_KEY: state.publicKey,
        DEVLENS_SECRET_KEY: state.secretKey,
      },
    },
    {
      // Test-only cross-origin fixtures (Step 1b): a page running the browser SDK, and an API on
      // another origin. Plain node runs the .mts directly (type stripping, Node >= 22.18).
      command: "node e2e/fixtures/server.mts",
      url: state.fixtureApp,
      reuseExistingServer: false,
      env: {
        DEVLENS_ENDPOINT: `${state.dashboard}/api/ingest`,
        DEVLENS_PUBLIC_KEY: state.publicKey,
      },
    },
    // Opt-in (needs Python 3.12+): a Flask backend instrumented with OpenTelemetry, sending to the
    // dashboard's OTLP endpoint, behind a page running the browser SDK (e2e/otlp.spec.ts).
    ...(process.env.DEVLENS_E2E_PYTHON === "1"
      ? [
          {
            command: "node e2e/fixtures/python-otel/start.mts",
            url: "http://localhost:3104/health",
            timeout: 300_000, // the first run creates a venv and installs requirements.txt
            reuseExistingServer: false,
            env: {
              DEVLENS_DASHBOARD: state.dashboard,
              DEVLENS_PUBLIC_KEY: state.publicKey,
              DEVLENS_SECRET_KEY: state.secretKey,
            },
          },
        ]
      : []),
  ],
});
