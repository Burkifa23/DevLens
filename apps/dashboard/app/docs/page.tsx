import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { DOCS, docMetadata } from "@/lib/docs-nav";

export const metadata: Metadata = docMetadata("/docs");

/** /docs: what DevLens is, the three pieces, and where to go next. */
export default function DocsOverview() {
  return (
    <DocPage
      href="/docs"
      title="DevLens documentation"
      lead="DevLens follows one user action from the browser, through your server, to the database. When something fails, it shows where, in plain words, and hands that evidence to your AI coding agent."
    >
      <H2 id="what-you-get">What you get</H2>
      <p>
        Every time someone uses your app, DevLens records a <strong>trace</strong>: the click, the
        request it sent, the server functions that ran and the database queries they made. Each of
        those steps is a <strong>span</strong>. When a trace fails, the dashboard:
      </p>
      <ul>
        <li>
          says where it broke before you click anything, for example{" "}
          <em>Broke at DemoUser.create · P2002 · registration.ts:14</em>;
        </li>
        <li>
          draws the trace as a graph in three lanes (Browser, Server, Database) with the failing
          path in red and the root cause as the one filled card;
        </li>
        <li>
          walks you through the failure step by step, in plain language built only from what was
          recorded;
        </li>
        <li>
          turns the failing path into a prompt you can paste into an AI coding agent, or that the
          agent fetches itself.
        </li>
      </ul>
      <p>
        Want to see it first? <Link href="/demo">The demo</Link> shows a real failure without an
        account.
      </p>

      <H2 id="how-it-works">How a click becomes a trace</H2>
      <ol>
        <li>
          <strong>In the browser</strong>, <code>@devlenshq/sdk-browser</code> records the action
          you wrap with <code>track</code> and every request it makes. It adds a standard{" "}
          <code>traceparent</code> header to those requests so the server knows which trace they
          belong to.
        </li>
        <li>
          <strong>On the server</strong>, the request continues the same trace. A Next.js app uses{" "}
          <code>@devlenshq/sdk-node</code>: it records the request, the functions you wrap with{" "}
          <code>span</code> and every Prisma query. Any other backend (Python, Java, .NET, Go, PHP,
          Ruby, Node) uses <Link href="/docs/other-languages">OpenTelemetry</Link>, which records
          its requests, functions and database queries, mostly with no code changes. Either way, the
          file and line where an error was thrown are noted.
        </li>
        <li>
          <strong>Both sides</strong> send their steps to the dashboard in small batches, in the
          background. They never slow down or change what your app returns: if DevLens is
          unreachable, steps are dropped and your app carries on.
        </li>
        <li>
          <strong>The dashboard</strong> joins the spans by trace, works out the failing path, and
          keeps them per project.
        </li>
      </ol>

      <H2 id="requirements">What it works with</H2>
      <p>DevLens is made of parts that depend on different things. Today:</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Works with</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Browser SDK</td>
              <td>
                Any web frontend: React, Vue, Svelte or plain JavaScript. The examples use Next.js,
                but nothing in the SDK needs it.
              </td>
            </tr>
            <tr>
              <td>Server SDK</td>
              <td>
                Node.js 22.18 or newer. Built and tested for Next.js route handlers (Next.js 16,
                Node.js runtime, not Edge). <code>withDevLens</code> wraps any async function that
                takes a standard <code>Request</code> and returns a <code>Response</code>, so other
                Fetch-style servers can call it too, but only Next.js is tested.
              </td>
            </tr>
            <tr>
              <td>Any other backend</td>
              <td>
                Python, Go, Java, .NET, Ruby, PHP, Node and more, through{" "}
                <Link href="/docs/other-languages">OpenTelemetry</Link>: keep your usual setup and
                point its exporter at DevLens. Tested end to end with Python (Flask + SQLAlchemy),
                and with recorded traces from Node and Java.
              </td>
            </tr>
            <tr>
              <td>Database steps</td>
              <td>
                Prisma with the server SDK (tested with Prisma 7). Through OpenTelemetry, any
                database its instrumentation covers.
              </td>
            </tr>
            <tr>
              <td>Dashboard, AI export and MCP server</td>
              <td>
                Anything above: they only see the recorded steps. The MCP server works with any
                agent that supports MCP.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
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
