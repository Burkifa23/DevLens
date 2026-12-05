import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";

export const metadata: Metadata = docMetadata("/docs/troubleshooting");

/**
 * /docs/troubleshooting: the problems people actually hit, each with how to check and how to fix.
 */
export default function Troubleshooting() {
  return (
    <DocPage
      href="/docs/troubleshooting"
      title="Troubleshooting"
      lead="Most problems show up in the browser's Network tab as a response from /api/ingest. Find the symptom below, check the cause, apply the fix."
    >
      <H2 id="no-traces">No traces appear</H2>
      <p>
        Open your app, open the browser&apos;s developer tools, go to <strong>Network</strong> and
        filter by <code>ingest</code>. Then use the app.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">You see</th>
              <th scope="col">Cause and fix</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                No request to <code>/api/ingest</code>
              </td>
              <td>
                <code>init</code> never ran, or the action isn&apos;t wrapped. Render the init
                component once in your root layout, wrap the action with <code>track</code>, and use
                the <code>fetch</code> it hands you. Spans are sent about two seconds after an
                action.
              </td>
            </tr>
            <tr>
              <td>
                <code>401</code>
              </td>
              <td>
                The key isn&apos;t recognised: a typo, or a key from another DevLens dashboard. Copy
                the public key again from Keys &amp; settings and restart the dev server so Next.js
                picks up the new environment. A lost secret key can be replaced there too.
              </td>
            </tr>
            <tr>
              <td>
                <code>403</code>
              </td>
              <td>
                The page&apos;s address isn&apos;t one of the project&apos;s allowed origins. They
                must match exactly, including the port: <code>http://localhost:3000</code> is not{" "}
                <code>http://127.0.0.1:3000</code>. Edit them in Keys &amp; settings.
              </td>
            </tr>
            <tr>
              <td>
                <code>429</code>
              </td>
              <td>
                More than 600 spans in a minute for this project. The SDKs pause for a minute and
                carry on.
              </td>
            </tr>
            <tr>
              <td>
                <code>413</code> or <code>400</code>
              </td>
              <td>The batch was too large or malformed. Update both SDKs to the same version.</td>
            </tr>
            <tr>
              <td>
                <code>202</code>, but nothing in the list
              </td>
              <td>
                You may be looking at another project. Check the key&apos;s project, and that the
                endpoint points at this dashboard.
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <H2 id="no-server-spans">Browser steps appear, server steps don&apos;t</H2>
      <p>
        With OpenTelemetry (any language other than Next.js), see{" "}
        <a href="#opentelemetry">OpenTelemetry traces don&apos;t arrive</a> below. With the Next.js
        SDK:
      </p>
      <ul>
        <li>
          The server needs <code>DEVLENS_SECRET_KEY</code> and the endpoint in its environment.
          Without them it records nothing, on purpose, so your app keeps working.
        </li>
        <li>
          Each route must be wrapped with <code>withDevLens</code> and use the Node.js runtime:{" "}
          <code>export const runtime = &quot;nodejs&quot;</code>.
        </li>
        <li>
          Import your <code>lib/devlens.ts</code> (the file that calls <code>configure</code>)
          before the route runs.
        </li>
      </ul>

      <H2 id="separate-traces">Browser and server steps show up as separate traces</H2>
      <p>
        The server didn&apos;t receive the <code>traceparent</code> header that links them, or
        didn&apos;t continue it. The request must go through the <code>fetch</code> that{" "}
        <code>track</code> provides. With OpenTelemetry, the default propagator already continues{" "}
        <code>traceparent</code>; if you set <code>OTEL_PROPAGATORS</code>, keep{" "}
        <code>tracecontext</code> in it. For an API on another origin, list it in{" "}
        <code>traceOrigins</code> when you call <code>init</code>, and have that API allow the
        header in its CORS preflight (
        <code>Access-Control-Allow-Headers: traceparent, content-type</code>). Without that, the
        browser blocks the request, so only list APIs you control.
      </p>

      <H2 id="no-source">
        No file and line, or a path inside <code>.next</code>
      </H2>
      <ul>
        <li>
          Start Node with <code>NODE_OPTIONS=--enable-source-maps</code>. Without it there are no
          source maps to read.
        </li>
        <li>
          Set <code>repoRoot</code> in <code>configure</code> to your repository&apos;s root, so
          paths come out relative to it.
        </li>
        <li>Database spans only record a location when the query fails.</li>
        <li>
          No location is ever guessed: if none of the stack points into your code, the field is left
          out.
        </li>
      </ul>

      <H2 id="no-github-link">The location isn&apos;t a link</H2>
      <p>
        Links need three things: a GitHub repository on the project, the full commit SHA passed as{" "}
        <code>commitSha</code> in <code>configure</code>, and a span sent by your server. See{" "}
        <Link href="/docs/quickstart#source-links">source links</Link>.
      </p>

      <H2 id="opentelemetry">OpenTelemetry traces don&apos;t arrive</H2>
      <p>
        Most SDKs log export failures at startup or on their first batch. The dashboard answers:
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Response</th>
              <th scope="col">Cause and fix</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>401</code>
              </td>
              <td>
                The <code>x-devlens-key</code> header is missing or wrong. Check{" "}
                <code>OTEL_EXPORTER_OTLP_TRACES_HEADERS</code>.
              </td>
            </tr>
            <tr>
              <td>
                <code>403</code>
              </td>
              <td>
                A public key (<code>pk_…</code>) was used. OpenTelemetry needs the secret key (
                <code>sk_…</code>).
              </td>
            </tr>
            <tr>
              <td>
                <code>415</code>
              </td>
              <td>
                The exporter isn&apos;t using HTTP, or compresses with something other than gzip.
                Set <code>OTEL_EXPORTER_OTLP_TRACES_PROTOCOL=http/protobuf</code> (gRPC isn&apos;t
                supported); <code>OTEL_EXPORTER_OTLP_COMPRESSION</code> may be <code>gzip</code> or{" "}
                <code>none</code>.
              </td>
            </tr>
            <tr>
              <td>
                <code>413</code>
              </td>
              <td>
                The request is over 1 MiB (after decompression), or holds more than 600 spans. Lower{" "}
                <code>OTEL_BSP_MAX_EXPORT_BATCH_SIZE</code> (the default, 512, fits).
              </td>
            </tr>
            <tr>
              <td>
                <code>404</code>
              </td>
              <td>
                The endpoint is wrong. It must end in <code>/api/otlp/v1/traces</code>, and be set
                with the <code>_TRACES_</code> variable, which is used as is.
              </td>
            </tr>
            <tr>
              <td>
                <code>200</code> with <code>rejectedSpans</code>
              </td>
              <td>
                Some spans had invalid ids, times or names and were dropped; the rest were stored.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        A Python, Java or Go step with no file and line: set <code>devlens.repo_root</code> in{" "}
        <code>OTEL_RESOURCE_ATTRIBUTES</code> to your repository&apos;s path, so stack-trace paths
        can be made relative. See <Link href="/docs/other-languages#setup">Connect a backend</Link>.
      </p>

      <H2 id="missing-parent">A card has a dashed border</H2>
      <p>
        Its parent step never arrived. Most often the browser tab closed before it could send its
        last spans: the SDK makes one attempt as the page closes, and that can be lost. The rest of
        the trace is still shown.
      </p>

      <H2 id="no-email">The confirm or reset email didn&apos;t arrive</H2>
      <ul>
        <li>
          Check your spam folder. The email comes from <code>noreply@devlenshq.dev</code>.
        </li>
        <li>
          Links expire: reset links after one hour, confirm links after 24 hours. Each works once,
          and a newer email replaces the older link.
        </li>
        <li>
          Ask again from <Link href="/forgot-password">Forgot password</Link>, or with Resend on the
          Projects page. At most 3 emails go to one address every 15 minutes.
        </li>
        <li>
          Running your own DevLens? Set <code>RESEND_API_KEY</code>, <code>EMAIL_FROM</code> and{" "}
          <code>APP_URL</code>.
        </li>
      </ul>

      <H2 id="agent">The AI agent can&apos;t reach DevLens</H2>
      <ul>
        <li>
          <em>Read token rejected</em>: the token was replaced or mistyped. Create a new one in Keys
          &amp; settings and update the agent&apos;s config.
        </li>
        <li>
          <em>Trace not found in this project</em>: the trace belongs to another project. Each read
          token covers one project.
        </li>
        <li>
          In Claude Code, <code>/mcp</code> lists the server and whether it connected. Restart the
          agent after changing its config.
        </li>
      </ul>
    </DocPage>
  );
}
