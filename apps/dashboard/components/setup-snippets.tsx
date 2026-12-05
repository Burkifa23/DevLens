import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { ConnectBackend } from "@/components/connect-backend";

// The snippet text and the code block moved to lib/snippets.ts and components/code-block.tsx (so
// the "Connect a backend" picker can use them without an import cycle); re-exported for existing
// imports.
export {
  BROWSER_INIT_SNIPPET,
  envSnippet,
  INSTALL_SNIPPET,
  NODE_INIT_SNIPPET,
} from "@/lib/snippets";
export { CodeBlock };

/**
 * Shown on a new project's trace list instead of a bare "No traces yet": connect the app (the
 * "Connect a backend" picker, for Next.js or any OpenTelemetry language), then use it. The page
 * around it keeps refreshing itself (`LiveRefresh`), so step 3 needs no button: the list replaces
 * the checklist as soon as a trace arrives.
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
          No traces yet. Connect your app, then use it. Your keys are also on{" "}
          <Link href={`/projects/${projectId}/settings`} className="underline underline-offset-4">
            Keys &amp; settings
          </Link>
          .
        </p>
      </div>
      <ol aria-label="Get your first trace" className="grid gap-6">
        <li className="grid min-w-0 gap-2">
          <h3 className="font-medium">1. Connect your app</h3>
          <ConnectBackend keys={{ origin: dashboardUrl ?? "<dashboard URL>", publicKey }} />
        </li>
        <li className="grid gap-1">
          <h3 className="font-medium">2. Record a trace</h3>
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
