import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { FailureVerdict } from "@/components/failure-verdict";
import { TraceExplorer } from "@/components/trace-explorer";
import { demoTrace } from "@/lib/demo-trace";

export const metadata: Metadata = {
  title: "Demo",
  description:
    "Explore a real failed request in DevLens: from the click, through the server, to the database error. No sign-up.",
  alternates: { canonical: "/demo" },
};

/**
 * /demo: the trace explorer on a bundled sample failure, open to everyone.
 *
 * It uses no database and has no export, so it exposes no real data and works when the database is
 * down.
 */
export default function DemoPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 px-4 pt-4 pb-10">
        <header className="grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Demo: a duplicate registration</h1>
          <FailureVerdict spans={demoTrace} />
          <p className="max-w-3xl text-sm text-muted-foreground">
            A sample trace from the DevLens demo app: someone registered an email that already
            exists. Choose <strong className="font-medium text-foreground">Walk through</strong> or{" "}
            <strong className="font-medium text-foreground">Replay</strong> to follow it step by
            step, from the click to the failing database query.
          </p>
        </header>
        <TraceExplorer spans={demoTrace} sourceLinks={{}} contextUrl="" demo />
      </main>
    </>
  );
}
