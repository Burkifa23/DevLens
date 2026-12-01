import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

/**
 * The environment variables an app needs to send spans to this project. The public key is
 * filled in; the secret key is only a placeholder, because it was shown once when the project
 * was created and is stored hashed. Used by the settings page and the first-trace checklist,
 * so the two can never drift apart.
 */
export function envSnippet(publicKey: string): string {
  return [
    `NEXT_PUBLIC_DEVLENS_ENDPOINT="<dashboard URL>/api/ingest"`,
    `NEXT_PUBLIC_DEVLENS_KEY="${publicKey}"`,
    `DEVLENS_SECRET_KEY="<the sk_ key you copied when you created the project>"`,
  ].join("\n");
}

/** Browser setup: `init` once from a client component, then wrap user actions with `track`. */
export const BROWSER_INIT_SNIPPET = `// app/devlens-init.tsx (render <DevLensInit /> once in your root layout)
"use client";
import { useEffect } from "react";
import { init } from "@devlens/sdk-browser";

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
import { track } from "@devlens/sdk-browser";
const res = await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));`;

/**
 * Server setup: `configure` once, wrap route handlers with `withDevLens`, the Prisma client
 * with `instrumentPrisma`. Uses the same env names as the demo app (apps/demo-app/lib/devlens.ts).
 */
export const NODE_INIT_SNIPPET = `// lib/devlens.ts (import it first in every API route)
import path from "node:path";
import { configure } from "@devlens/sdk-node";

const endpoint = process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT;
const secretKey = process.env.DEVLENS_SECRET_KEY; // server only, never NEXT_PUBLIC_
// Telemetry must never break your app: without keys, record nothing and carry on.
if (endpoint && secretKey) {
  configure({ endpoint, secretKey, repoRoot: path.resolve(process.cwd()) }); // repo-relative source paths
}

// lib/db.ts
import { instrumentPrisma } from "@devlens/sdk-node";
export const prisma = instrumentPrisma(new PrismaClient({ adapter }));

// app/api/register/route.ts
import { withDevLens } from "@devlens/sdk-node";
export const runtime = "nodejs";
export const POST = withDevLens("POST /api/register", async (req) => { /* your handler */ });`;

/**
 * The SDKs are workspace packages in this repository (`packages/sdk-*`, `"private": true`), not
 * on npm, so the honest install command is a workspace one, the way apps/demo-app uses them.
 */
export const INSTALL_SNIPPET = "pnpm --filter <your-app> add @devlens/sdk-browser@workspace:* @devlens/sdk-node@workspace:*";

/** A code block with a copy button. */
function Snippet({ code, label }: { code: string; label: string }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <CopyButton value={code} label={`Copy ${label.toLowerCase()}`} />
      </div>
      <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">{code}</pre>
    </div>
  );
}

/**
 * Shown on a new project's trace list instead of a bare "No traces yet": the three things to do
 * before the first trace appears. The page around it keeps refreshing itself (`LiveRefresh`),
 * so step 3 needs no button: the list replaces the checklist as soon as a trace arrives.
 */
export function FirstTraceChecklist({ projectId, publicKey }: { projectId: string; publicKey: string }) {
  return (
    <section aria-labelledby="first-trace" className="grid gap-4 rounded-xl border p-5">
      <div className="grid gap-1">
        <h2 id="first-trace" className="text-lg font-semibold">
          Get your first trace
        </h2>
        <p className="text-sm text-muted-foreground">
          No traces yet. Three steps connect your app to this project. Your keys are also on{" "}
          <Link href={`/projects/${projectId}/settings`} className="underline underline-offset-4">
            Keys &amp; settings
          </Link>
          .
        </p>
      </div>
      <ol aria-label="Get your first trace" className="grid gap-6">
        <li className="grid gap-2">
          <h3 className="font-medium">1. Add your keys</h3>
          <p className="text-sm text-muted-foreground">Put these in your app&apos;s environment (for example <code className="font-mono text-xs">.env.local</code>).</p>
          <Snippet code={envSnippet(publicKey)} label="Environment" />
        </li>
        <li className="grid gap-2">
          <h3 className="font-medium">2. Install the SDKs</h3>
          <p className="text-sm text-muted-foreground">
            The SDKs live in the DevLens repository (<code className="font-mono text-xs">packages/sdk-browser</code>,{" "}
            <code className="font-mono text-xs">packages/sdk-node</code>) and are not on npm yet. Add your app to the
            workspace, then install them from there:
          </p>
          <Snippet code={INSTALL_SNIPPET} label="Install" />
          <Snippet code={BROWSER_INIT_SNIPPET} label="Browser setup" />
          <Snippet code={NODE_INIT_SNIPPET} label="Server setup" />
        </li>
        <li className="grid gap-1">
          <h3 className="font-medium">3. Record a trace</h3>
          <p className="text-sm text-muted-foreground">
            Use your app. This page updates by itself when the first trace arrives.
          </p>
        </li>
      </ol>
    </section>
  );
}
