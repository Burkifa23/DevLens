/**
 * The environment variables an app needs to send spans here. The secret key is a placeholder unless
 * `secretKey` is passed, which is possible only right after creating the project.
 */
export function envSnippet(
  publicKey: string,
  dashboardUrl = "<dashboard URL>",
  secretKey?: string,
): string {
  return [
    `NEXT_PUBLIC_DEVLENS_ENDPOINT="${dashboardUrl}/api/ingest"`,
    `NEXT_PUBLIC_DEVLENS_KEY="${publicKey}"`,
    `DEVLENS_SECRET_KEY="${secretKey ?? "<the sk_ key you copied when you created the project>"}"`,
  ].join("\n");
}

/**
 * One file of the Next.js setup: where it goes, what it does, and its code (shown with its own
 * Copy).
 */
export type SetupFile = { path: string; note: string; code: string };

/** The Next.js setup, one entry per file so each can be copied into place. */
export const NEXT_SETUP_FILES: readonly SetupFile[] = [
  {
    path: "app/devlens-init.tsx",
    note: "Starts the browser SDK. Render <DevLensInit /> once in your root layout.",
    code: `"use client";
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
}`,
  },
  {
    path: "Any component where a user action calls your API",
    note: "Wrap the action with track, and use the fetch it hands you.",
    code: `import { track } from "@devlenshq/sdk-browser";

const res = await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));`,
  },
  {
    path: "lib/devlens.ts",
    note: "Starts the server SDK. Import it first in every API route.",
    code: `import path from "node:path";
import { configure } from "@devlenshq/sdk-node";

const endpoint = process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT;
const secretKey = process.env.DEVLENS_SECRET_KEY; // server only, never NEXT_PUBLIC_
// Telemetry must never break your app: without keys, record nothing and carry on.
if (endpoint && secretKey) {
  // Repo-relative source paths.
  configure({ endpoint, secretKey, repoRoot: path.resolve(process.cwd()) });
}`,
  },
  {
    path: "lib/db.ts",
    note: "Records every Prisma query (model and operation only, never its arguments).",
    code: `import { instrumentPrisma } from "@devlenshq/sdk-node";

export const prisma = instrumentPrisma(new PrismaClient({ adapter }));`,
  },
  {
    path: "app/api/…/route.ts (each route)",
    note: "Records the request and continues the browser's trace. Routes must use the Node.js runtime.",
    code: `import "@/lib/devlens";
import { withDevLens } from "@devlenshq/sdk-node";

export const runtime = "nodejs";
export const POST = withDevLens("POST /api/register", async (req) => { /* your handler */ });`,
  },
];

const fileBlock = (f: SetupFile) => `// ${f.path}\n${f.code}`;

/** The browser half of the setup as one text (kept for tests and plain-text use). */
export const BROWSER_INIT_SNIPPET = NEXT_SETUP_FILES.slice(0, 2).map(fileBlock).join("\n\n");

/** The server half of the setup as one text (kept for tests and plain-text use). */
export const NODE_INIT_SNIPPET = NEXT_SETUP_FILES.slice(2).map(fileBlock).join("\n\n");

/** Installs the SDKs from npm. `@devlenshq/shared` comes along as a dependency. */
export const INSTALL_SNIPPET = "npm install @devlenshq/sdk-browser @devlenshq/sdk-node";
