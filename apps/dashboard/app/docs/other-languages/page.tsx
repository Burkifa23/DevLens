import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { ConnectBackend } from "@/components/connect-backend";
import { requestOrigin } from "@/lib/request-origin";

export const metadata: Metadata = docMetadata("/docs/other-languages");

/**
 * /docs/other-languages: sending traces from any backend through OpenTelemetry (OTLP), how the
 * browser SDK links to them, what DevLens reads from them and what it never keeps.
 */
export default async function OtherLanguages() {
  const origin = await requestOrigin();
  return (
    <DocPage
      href="/docs/other-languages"
      title="Connect a backend"
      lead="Any backend that uses OpenTelemetry can send its traces to DevLens: Python, Go, Java, .NET, Ruby, PHP, Node and more. Keep your usual OpenTelemetry setup and point it here."
    >
      <H2 id="setup">Point OpenTelemetry at DevLens</H2>
      <p>
        Choose your stack. Most languages need no code changes: OpenTelemetry&apos;s own tools
        instrument your app when it starts, and a few environment variables send its traces here.
        Use the project&apos;s <strong>secret key</strong>; the same picker appears in your
        project&apos;s settings with its keys filled in. DevLens accepts OTLP over HTTP as protobuf
        or JSON, optionally gzip-compressed.
      </p>
      <p>
        Using an AI coding agent? <strong>Set up with your agent</strong> copies the steps for your
        stack as a prompt to paste into Claude Code, Cursor or any agent, which then makes the
        changes in your repository. Your secret key is never in the prompt: paste it into your
        environment file yourself.
      </p>
      <ConnectBackend keys={{ origin, publicKey: "pk_…" }} initial="python" />
      <p>
        <code>devlens.repo_root</code> lets DevLens turn absolute paths in stack traces into paths
        inside your repository, and <code>devlens.commit_sha</code> turns them into links to the
        exact line on GitHub. Without them you still get traces; file locations that can&apos;t be
        made relative are left out rather than guessed. Rust, Elixir and other languages with an
        OpenTelemetry SDK work the same way: install its OTLP HTTP exporter and set the same
        variables.
      </p>

      <H2 id="browser">Linking the browser</H2>
      <p>
        Add the <Link href="/docs/quickstart#connect">browser SDK</Link> to your frontend as usual.
        Its requests carry a standard <code>traceparent</code> header, which OpenTelemetry continues
        on the server by default, so the click, the request, the server code and the database query
        appear as one trace. For an API on another origin, list it in <code>traceOrigins</code> and
        allow the header in its CORS settings (see{" "}
        <Link href="/docs/troubleshooting#separate-traces">Troubleshooting</Link>).
      </p>

      <H2 id="mapping">What DevLens reads from a trace</H2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">DevLens shows</th>
              <th scope="col">From OpenTelemetry</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Database step</td>
              <td>
                Spans with a database system (<code>db.system.name</code>). The table and operation,
                never the query.
              </td>
            </tr>
            <tr>
              <td>Server step</td>
              <td>Spans with an HTTP method: method, path (no query string) and status.</td>
            </tr>
            <tr>
              <td>Function step</td>
              <td>Every other span, such as your own code wrapped in a span.</td>
            </tr>
            <tr>
              <td>Failed, and the error</td>
              <td>
                Spans with an error status; the message from the recorded exception, first line
                only.
              </td>
            </tr>
            <tr>
              <td>File and line</td>
              <td>
                <code>code.file.path</code> and <code>code.line.number</code>, or the first frame of
                your own code in the exception&apos;s stack trace.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <H2 id="never-stored">What is never stored</H2>
      <p>
        OpenTelemetry records more than DevLens needs. These are dropped on arrival, before anything
        is saved: SQL text (<code>db.query.text</code>, <code>db.statement</code>), full URLs and
        query strings, request headers, user attributes (<code>enduser.*</code>, <code>user.*</code>
        ), and every attribute not listed above. Database error messages keep only their first line,
        and quoted values in them are hidden:{" "}
        <code>Duplicate entry &apos;alice@example.com&apos;</code> is stored as{" "}
        <code>Duplicate entry &apos;…&apos;</code>. See{" "}
        <Link href="/docs/security">Security and privacy</Link>.
      </p>

      <H2 id="noise">Quieting noisy instrumentation</H2>
      <p>
        Automatic instrumentation can record many small steps (middleware, template rendering, file
        reads), and every span counts toward the project&apos;s 600 spans per minute. Switch off
        what you don&apos;t need, for example{" "}
        <code>OTEL_PYTHON_DISABLED_INSTRUMENTATIONS=jinja2,urllib3</code>,{" "}
        <code>OTEL_NODE_DISABLED_INSTRUMENTATIONS=fs,dns</code> or, for the Java agent,{" "}
        <code>OTEL_INSTRUMENTATION_&lt;NAME&gt;_ENABLED=false</code>.
      </p>
    </DocPage>
  );
}
