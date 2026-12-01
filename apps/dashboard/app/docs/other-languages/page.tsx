import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { CodeBlock } from "@/components/setup-snippets";
import { requestOrigin } from "@/lib/request-origin";

export const metadata: Metadata = { title: "Other languages · Docs" };

/** The environment every OpenTelemetry SDK reads, pointed at this dashboard. */
function otelEnv(origin: string): string {
  return [
    `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="${origin}/api/otlp/v1/traces"`,
    `OTEL_EXPORTER_OTLP_TRACES_HEADERS="x-devlens-key=<your sk_ secret key>"`,
    `OTEL_EXPORTER_OTLP_TRACES_PROTOCOL="http/protobuf"`,
    `OTEL_SERVICE_NAME="my-api"`,
    `# Optional: repo-relative file:line, and links to GitHub`,
    `OTEL_RESOURCE_ATTRIBUTES="devlens.repo_root=/path/to/your/repo,devlens.commit_sha=<40-character commit>"`,
  ].join("\n");
}

const PYTHON = `pip install opentelemetry-distro opentelemetry-exporter-otlp-proto-http
opentelemetry-bootstrap -a install   # adds instrumentation for the libraries you use (Flask, Django, SQLAlchemy, psycopg, …)
opentelemetry-instrument flask --app app run   # or: opentelemetry-instrument gunicorn app:app`;

const JAVA = `# Download opentelemetry-javaagent.jar from the OpenTelemetry Java instrumentation releases, then:
java -javaagent:opentelemetry-javaagent.jar -jar my-api.jar`;

const GO = `import (
    "go.opentelemetry.io/otel"
    "go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
    sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

exporter, _ := otlptracehttp.New(ctx) // reads the OTEL_EXPORTER_OTLP_TRACES_* variables above
otel.SetTracerProvider(sdktrace.NewTracerProvider(sdktrace.WithBatcher(exporter)))
// Then wrap your handlers with otelhttp and your database with otelsql (or your driver's OTel package).`;

const DOTNET = `dotnet add package OpenTelemetry.Extensions.Hosting
dotnet add package OpenTelemetry.Exporter.OpenTelemetryProtocol
dotnet add package OpenTelemetry.Instrumentation.AspNetCore

// Program.cs
builder.Services.AddOpenTelemetry().WithTracing(t => t
    .AddAspNetCoreInstrumentation()
    .AddOtlpExporter()); // reads the same variables`;

/**
 * /docs/other-languages: sending traces from any backend through OpenTelemetry (OTLP), how the
 * browser SDK links to them, what DevLens reads from them and what it never keeps.
 */
export default async function OtherLanguages() {
  const origin = await requestOrigin();
  return (
    <DocPage
      href="/docs/other-languages"
      title="Other languages"
      lead="Any backend that uses OpenTelemetry can send its traces to DevLens: Python, Go, Java, .NET, Ruby, PHP, Node and more. Keep your usual OpenTelemetry setup and point it here."
    >
      <H2 id="setup">Point OpenTelemetry at DevLens</H2>
      <p>
        Every OpenTelemetry SDK reads these environment variables. Use the project&apos;s <strong>secret key</strong>{" "}
        (from when you created the project): traces from servers are trusted like the Node SDK&apos;s. DevLens accepts
        OTLP over HTTP as protobuf, the default for most SDKs, or as JSON.
      </p>
      <CodeBlock code={otelEnv(origin)} label="Environment" />
      <p>
        <code>devlens.repo_root</code> lets DevLens turn absolute paths in stack traces into paths inside your
        repository, and <code>devlens.commit_sha</code> turns them into links to the exact line on GitHub. Without them
        you still get traces; file locations that can&apos;t be made relative are left out rather than guessed.
      </p>

      <H2 id="python">Python</H2>
      <CodeBlock code={PYTHON} label="Python" />

      <H2 id="java">Java and Kotlin</H2>
      <CodeBlock code={JAVA} label="Java" />

      <H2 id="go">Go</H2>
      <CodeBlock code={GO} label="Go" />

      <H2 id="dotnet">.NET</H2>
      <CodeBlock code={DOTNET} label=".NET" />
      <p>
        Ruby, PHP, Rust and others work the same way: install that language&apos;s OpenTelemetry SDK and OTLP HTTP
        exporter, and set the variables above.
      </p>

      <H2 id="browser">Linking the browser</H2>
      <p>
        Add the <Link href="/docs/quickstart#browser">browser SDK</Link> to your frontend as usual. Its requests carry a
        standard <code>traceparent</code> header, which OpenTelemetry continues on the server by default, so the click,
        the request, the server code and the database query appear as one trace. For an API on another origin, list it
        in <code>traceOrigins</code> and allow the header in its CORS settings (see{" "}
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
            <tr><td>Database step</td><td>Spans with a database system (<code>db.system.name</code>). The table and operation, never the query.</td></tr>
            <tr><td>Server step</td><td>Spans with an HTTP method: method, path (no query string) and status.</td></tr>
            <tr><td>Function step</td><td>Every other span, such as your own code wrapped in a span.</td></tr>
            <tr><td>Failed, and the error</td><td>Spans with an error status; the message from the recorded exception, first line only.</td></tr>
            <tr><td>File and line</td><td><code>code.file.path</code> and <code>code.line.number</code>, or the first frame of your own code in the exception&apos;s stack trace.</td></tr>
          </tbody>
        </table>
      </div>

      <H2 id="never-stored">What is never stored</H2>
      <p>
        OpenTelemetry records more than DevLens needs. These are dropped on arrival, before anything is saved: SQL
        text (<code>db.query.text</code>, <code>db.statement</code>), full URLs and query strings, request headers,
        user attributes (<code>enduser.*</code>, <code>user.*</code>), and every attribute not listed above. Database
        error messages keep only their first line, and quoted values in them are hidden: <code>Duplicate entry
        &apos;alice@example.com&apos;</code> is stored as <code>Duplicate entry &apos;…&apos;</code>. See{" "}
        <Link href="/docs/security">Security and privacy</Link>.
      </p>

      <H2 id="noise">Quieting noisy instrumentation</H2>
      <p>
        Automatic instrumentation can record many small steps (middleware, template rendering, file reads), and every
        span counts toward the project&apos;s 600 spans per minute. Switch off what you don&apos;t need, for example{" "}
        <code>OTEL_PYTHON_DISABLED_INSTRUMENTATIONS=jinja2,urllib3</code>,{" "}
        <code>OTEL_NODE_DISABLED_INSTRUMENTATIONS=fs,dns</code> or, for the Java agent,{" "}
        <code>OTEL_INSTRUMENTATION_&lt;NAME&gt;_ENABLED=false</code>.
      </p>
    </DocPage>
  );
}
