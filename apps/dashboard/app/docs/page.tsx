import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { DOCS } from "@/lib/docs-nav";

export const metadata: Metadata = { title: "Docs", description: "How DevLens traces a failure from the click to the database." };

/** /docs: what DevLens is, the three pieces, and where to go next. */
export default function DocsOverview() {
  return (
    <DocPage
      href="/docs"
      title="DevLens documentation"
      lead="DevLens follows one user action from the browser, through your Next.js server, to the database. When something fails, it shows where, in plain words, and hands that evidence to your AI coding agent."
    >
      <H2 id="what-you-get">What you get</H2>
      <p>
        Every time someone uses your app, DevLens records a <strong>trace</strong>: the click, the request it sent, the
        server functions that ran and the database queries they made. Each of those steps is a <strong>span</strong>.
        When a trace fails, the dashboard:
      </p>
      <ul>
        <li>
          says where it broke before you click anything, for example <em>Broke at DemoUser.create · P2002 · registration.ts:14</em>;
        </li>
        <li>draws the trace as a graph in three lanes (Browser, Server, Database) with the failing path in red and the root cause as the one filled card;</li>
        <li>walks you through the failure step by step, in plain language built only from what was recorded;</li>
        <li>turns the failing path into a prompt you can paste into an AI coding agent, or that the agent fetches itself.</li>
      </ul>
      <p>
        Want to see it first? <Link href="/demo">The demo</Link> shows a real failure without an account.
      </p>

      <H2 id="how-it-works">How a click becomes a trace</H2>
      <ol>
        <li>
          <strong>In the browser</strong>, <code>@devlenshq/sdk-browser</code> records the action you wrap with{" "}
          <code>track</code> and every request it makes. It adds a standard <code>traceparent</code> header to those
          requests so the server knows which trace they belong to.
        </li>
        <li>
          <strong>On the server</strong>, <code>@devlenshq/sdk-node</code> picks up that header, records the request,
          the functions you wrap with <code>span</code> and every Prisma query, and notes the file and line where an
          error was thrown.
        </li>
        <li>
          <strong>Both SDKs</strong> send their spans to the dashboard in small batches, in the background. They never
          slow down or change what your app returns: if DevLens is unreachable, spans are dropped and your app carries
          on.
        </li>
        <li>
          <strong>The dashboard</strong> joins the spans by trace, works out the failing path, and keeps them per
          project.
        </li>
      </ol>

      <H2 id="requirements">What it works with</H2>
      <ul>
        <li>Next.js with the App Router (tested with Next.js 16). Instrumented API routes run on the Node.js runtime, not Edge.</li>
        <li>Node.js 22.18 or newer on the server.</li>
        <li>Prisma for database spans (tested with Prisma 7). Optional: without it you still get browser, request and function spans.</li>
      </ul>

      <H2 id="pages">In these docs</H2>
      <ul>
        {DOCS.slice(1).map((doc) => (
          <li key={doc.href}>
            <Link href={doc.href}>{doc.title}</Link>: {doc.summary}
          </li>
        ))}
      </ul>
    </DocPage>
  );
}
