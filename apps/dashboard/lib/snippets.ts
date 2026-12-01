/**
 * The environment variables an app needs to send spans to this project. The public key is
 * filled in; the secret key is only a placeholder, because it was shown once when the project
 * was created and is stored hashed (pass `secretKey` only right after creating the project, the
 * one moment it is known). `dashboardUrl` is the address this page is served from, when
 * the page knows it, so the endpoint can be pasted as it is. Used by the settings page and the first-trace checklist,
 * so the two can never drift apart.
 */
export function envSnippet(publicKey: string, dashboardUrl = "<dashboard URL>", secretKey?: string): string {
  return [
    `NEXT_PUBLIC_DEVLENS_ENDPOINT="${dashboardUrl}/api/ingest"`,
    `NEXT_PUBLIC_DEVLENS_KEY="${publicKey}"`,
    `DEVLENS_SECRET_KEY="${secretKey ?? "<the sk_ key you copied when you created the project>"}"`,
  ].join("\n");
}

/** Browser setup: `init` once from a client component, then wrap user actions with `track`. */
export const BROWSER_INIT_SNIPPET = `// app/devlens-init.tsx (render <DevLensInit /> once in your root layout)
"use client";
import { useEffect } from "react";
import { init } from "@devlenshq/sdk-browser";

export function DevLensInit() {
  useEffect(() => {
    init({
      endpoint: process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT!,
      publicKey: process.env.NEXT_PUBLIC_DEVLENS_KEY!,
    });
  }, []);
  return null;
}

// Wherever a user action calls your API:
import { track } from "@devlenshq/sdk-browser";
const res = await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));`;

/**
 * Server setup: `configure` once, wrap route handlers with `withDevLens`, the Prisma client
 * with `instrumentPrisma`. Uses the same env names as the demo app (apps/demo-app/lib/devlens.ts).
 */
export const NODE_INIT_SNIPPET = `// lib/devlens.ts (import it first in every API route)
import path from "node:path";
import { configure } from "@devlenshq/sdk-node";

const endpoint = process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT;
const secretKey = process.env.DEVLENS_SECRET_KEY; // server only, never NEXT_PUBLIC_
// Telemetry must never break your app: without keys, record nothing and carry on.
if (endpoint && secretKey) {
  configure({ endpoint, secretKey, repoRoot: path.resolve(process.cwd()) }); // repo-relative source paths
}

// lib/db.ts
import { instrumentPrisma } from "@devlenshq/sdk-node";
export const prisma = instrumentPrisma(new PrismaClient({ adapter }));

// app/api/register/route.ts
import { withDevLens } from "@devlenshq/sdk-node";
export const runtime = "nodejs";
export const POST = withDevLens("POST /api/register", async (req) => { /* your handler */ });`;

/**
 * Installing the SDKs from npm. They are built and published from `packages/` (see
 * docs/architecture.md "Publishing the SDKs and the MCP server"); `@devlenshq/shared` comes along as a dependency.
 */
export const INSTALL_SNIPPET = "npm install @devlenshq/sdk-browser @devlenshq/sdk-node";
