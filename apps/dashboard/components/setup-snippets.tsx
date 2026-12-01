import Link from "next/link";
import { CopyButton } from "@/components/copy-button";

/**
 * The environment variables an app needs to send spans to this project. The public key is
 * filled in; the secret key is only a placeholder, because it was shown once when the project
 * was created and is stored hashed. `dashboardUrl` is the address this page is served from, when
 * the page knows it, so the endpoint can be pasted as it is. Used by the settings page and the first-trace checklist,
 * so the two can never drift apart.
 */
export function envSnippet(publicKey: string, dashboardUrl = "<dashboard URL>"): string {
  return [
    `NEXT_PUBLIC_DEVLENS_ENDPOINT="${dashboardUrl}/api/ingest"`,
    `NEXT_PUBLIC_DEVLENS_KEY="${publicKey}"`,
    `DEVLENS_SECRET_KEY="<the sk_ key you copied when you created the project>"`,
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

/** A labelled code block with a copy button. Shared by the first-trace checklist and the docs. */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-xs font-medium text-muted-foreground">{label}</span>
        <CopyButton value={code} label={`Copy ${label.toLowerCase()}`} short="Copy" />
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
export function FirstTraceChecklist({
  projectId,
  publicKey,
  dashboardUrl,
}: {
  projectId: string;
  publicKey: string;
  dashboardUrl?: string;
}) {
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
          <CodeBlock code={envSnippet(publicKey, dashboardUrl)} label="Environment" />
        </li>
        <li className="grid gap-2">
          <h3 className="font-medium">2. Install the SDKs</h3>
          <CodeBlock code={INSTALL_SNIPPET} label="Install" />
          <CodeBlock code={BROWSER_INIT_SNIPPET} label="Browser setup" />
          <CodeBlock code={NODE_INIT_SNIPPET} label="Server setup" />
        </li>
        <li className="grid gap-1">
          <h3 className="font-medium">3. Record a trace</h3>
          <p className="text-sm text-muted-foreground">
            Use your app. This page updates by itself when the first trace arrives. Stuck? See{" "}
            <Link href="/docs/troubleshooting#no-traces" className="underline underline-offset-4">
              Troubleshooting
            </Link>
            , or the full{" "}
            <Link href="/docs/quickstart" className="underline underline-offset-4">
              Quickstart
            </Link>
            .
          </p>
        </li>
      </ol>
    </section>
  );
}
