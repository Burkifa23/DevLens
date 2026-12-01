import type { Metadata } from "next";
import Link from "next/link";
import { TraceExplorer } from "@/components/trace-explorer";
import { demoTrace } from "@/lib/demo-trace";

export const metadata: Metadata = { title: "Demo" };

/**
 * /demo — the trace explorer on a bundled sample failure, open to everyone.
 *
 * Safe to make public: it reads no session and touches no database. The spans come from
 * `lib/demo-trace.ts`, which ships with the app and holds no personal data, and the explorer
 * runs in `demo` mode, so there is no export endpoint to call. `proxy.ts` only guards
 * `/projects`, so this route needs no exception. Because it has no database, it still works
 * if the database is down, which also makes it the fallback for a live demo.
 */
export default function DemoPage() {
  return (
    <main className="mx-auto grid w-full max-w-7xl gap-4 px-4 py-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          DevLens
        </Link>{" "}
        / <span className="text-foreground">Demo</span>
      </nav>
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Demo: a duplicate registration</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A sample trace from the DevLens demo app: someone registered an email that already exists. Choose{" "}
          <strong className="font-medium text-foreground">Walk through</strong> or{" "}
          <strong className="font-medium text-foreground">Replay</strong> to follow it step by step, from the click to the
          failing database query.
        </p>
      </header>
      <TraceExplorer spans={demoTrace} sourceLinks={{}} contextUrl="" demo />
    </main>
  );
}
