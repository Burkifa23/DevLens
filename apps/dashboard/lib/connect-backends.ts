import {
  BROWSER_INIT_SNIPPET,
  envSnippet,
  INSTALL_SNIPPET,
  NEXT_SETUP_FILES,
  NODE_INIT_SNIPPET,
  type SetupFile,
} from "@/lib/snippets";
import type { StackSlug } from "@/components/stack-logos";

/**
 * What the "Connect a backend" picker offers (components/connect-backend.tsx): each stack, its
 * logo, and whether it works with zero code changes. Next.js uses the DevLens SDKs; every other
 * backend uses that language's official OpenTelemetry tooling, sending to `/api/otlp/v1/traces`.
 */
export const BACKENDS = [
  { id: "nextjs", label: "Next.js", logo: "nextdotjs", zeroCode: false },
  { id: "python", label: "Python", logo: "python", zeroCode: true },
  { id: "java", label: "Java / Kotlin", logo: "openjdk", zeroCode: true },
  { id: "dotnet", label: ".NET", logo: "dotnet", zeroCode: true },
  { id: "node", label: "Node.js", logo: "nodedotjs", zeroCode: true },
  { id: "php", label: "PHP", logo: "php", zeroCode: true },
  { id: "go", label: "Go", logo: "go", zeroCode: false },
  { id: "ruby", label: "Ruby", logo: "ruby", zeroCode: false },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  logo: StackSlug;
  zeroCode: boolean;
}>;

export type BackendId = (typeof BACKENDS)[number]["id"];

/**
 * The things to do for one backend: install, environment, run (or the code to add), and for
 * OpenTelemetry stacks the browser SDK, so the click that started a request joins the trace.
 */
export type ConnectSteps = {
  install: string;
  env: string;
  run: string;
  /** When set (Next.js), the setup code as one block per file, shown instead of `run`. */
  files?: readonly SetupFile[];
  note?: string;
  browser?: { install: string; code: string };
};

/**
 * The keys and address to fill in. The secret key is known only right after creating the project.
 */
export type ConnectKeys = { origin: string; publicKey: string; secretKey?: string };

const SECRET_PLACEHOLDER = "<your sk_ secret key>";

/**
 * The OpenTelemetry environment every SDK reads, pointed at this dashboard, as `export` lines: the
 * zero-code tools are started from a shell, and a plain `KEY=value` there isn't passed to the app.
 * `extra` adds language-specific lines.
 */
function otelEnv({ origin, secretKey }: ConnectKeys, extra: string[] = []): string {
  const lines = [
    `OTEL_SERVICE_NAME="my-api"`,
    `OTEL_TRACES_EXPORTER="otlp"`,
    `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="${origin}/api/otlp/v1/traces"`,
    `OTEL_EXPORTER_OTLP_TRACES_HEADERS="x-devlens-key=${secretKey ?? SECRET_PLACEHOLDER}"`,
    `OTEL_EXPORTER_OTLP_TRACES_PROTOCOL="http/protobuf"`,
    `OTEL_METRICS_EXPORTER="none"`,
    `OTEL_LOGS_EXPORTER="none"`,
    ...extra,
  ];
  return [
    ...lines.map((l) => `export ${l}`),
    `# Optional: file:line inside your repository, and links to GitHub (run from the repository root)`,
    `export OTEL_RESOURCE_ATTRIBUTES="devlens.repo_root=$PWD,devlens.commit_sha=<40-character commit>"`,
  ].join("\n");
}

/**
 * The browser SDK for a frontend in front of an OpenTelemetry backend: any web app, any bundler.
 * The public key is safe in browser code; the secret key never goes here.
 */
function browserStep({ origin, publicKey }: ConnectKeys): { install: string; code: string } {
  return {
    install: "npm install @devlenshq/sdk-browser",
    code: `import { init, track } from "@devlenshq/sdk-browser";

// Once, when your frontend starts:
init({ endpoint: "${origin}/api/ingest", publicKey: "${publicKey}" });

// Wrap each user action that calls your API, and use the fetch it hands you:
const res = await track("Submit registration", (fetch) => fetch("/api/register", { method: "POST", body }));`,
  };
}

/**
 * The install, environment and run steps for `backend`, with the dashboard address and keys filled
 * in.
 */
export function connectSteps(backend: BackendId, keys: ConnectKeys): ConnectSteps {
  const steps = otelSteps(backend, keys);
  return backend === "nextjs" ? steps : { ...steps, browser: browserStep(keys) };
}

function otelSteps(backend: BackendId, keys: ConnectKeys): ConnectSteps {
  switch (backend) {
    case "nextjs":
      return {
        install: INSTALL_SNIPPET,
        env: envSnippet(keys.publicKey, keys.origin, keys.secretKey),
        run: `${BROWSER_INIT_SNIPPET}\n\n${NODE_INIT_SNIPPET}`,
        files: NEXT_SETUP_FILES,
        note: "The DevLens SDKs record the browser too, with file:line from your TypeScript source.",
      };
    case "python":
      return {
        install:
          "pip install opentelemetry-distro opentelemetry-exporter-otlp-proto-http\nopentelemetry-bootstrap -a install   # adds instrumentation for the libraries you use",
        env: otelEnv(keys),
        run: "opentelemetry-instrument python app.py\n# or: opentelemetry-instrument gunicorn app:app\n# or: opentelemetry-instrument flask --app app run",
      };
    case "java":
      return {
        install:
          "curl -L -O https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/latest/download/opentelemetry-javaagent.jar",
        env: otelEnv(keys),
        run: "java -javaagent:opentelemetry-javaagent.jar -jar my-api.jar",
        note: "Works for Kotlin, Scala and any JVM app, including Spring Boot.",
      };
    case "dotnet":
      return {
        install:
          "curl -sSfL https://github.com/open-telemetry/opentelemetry-dotnet-instrumentation/releases/latest/download/otel-dotnet-auto-install.sh -O\nsh ./otel-dotnet-auto-install.sh",
        env: otelEnv(keys),
        run: ". $HOME/.otel-dotnet-auto/instrument.sh\ndotnet run   # or: dotnet MyApi.dll",
        note: "On Windows, use the OpenTelemetry.DotNet.Auto PowerShell module instead of the shell script.",
      };
    case "node":
      return {
        install: "npm install @opentelemetry/api @opentelemetry/auto-instrumentations-node",
        env: otelEnv(keys, [`OTEL_NODE_DISABLED_INSTRUMENTATIONS="fs,dns,net"`]),
        run: "node --require @opentelemetry/auto-instrumentations-node/register app.js",
        note: "For Next.js, use the Next.js tab: the DevLens SDKs also record the browser and source lines.",
      };
    case "php":
      return {
        install:
          "pecl install opentelemetry   # then add extension=opentelemetry to php.ini\ncomposer require open-telemetry/sdk open-telemetry/exporter-otlp php-http/guzzle7-adapter\ncomposer require open-telemetry/opentelemetry-auto-laravel   # or -auto-slim, -auto-symfony, … for your framework",
        env: otelEnv(keys, [`OTEL_PHP_AUTOLOAD_ENABLED="true"`]),
        run: "php artisan serve   # run your app as usual; the extension instruments it",
      };
    case "go":
      return {
        install:
          "go get go.opentelemetry.io/otel go.opentelemetry.io/otel/sdk go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp",
        env: otelEnv(keys),
        run: `// Go has no zero-code option: add this to main().
exporter, _ := otlptracehttp.New(ctx) // reads the OTEL_EXPORTER_OTLP_TRACES_* variables
otel.SetTracerProvider(sdktrace.NewTracerProvider(sdktrace.WithBatcher(exporter)))
otel.SetTextMapPropagator(propagation.TraceContext{}) // continue the browser's traceparent
http.Handle("/", otelhttp.NewHandler(mux, "server"))`,
        note: "Wrap your database with otelsql or your driver's OpenTelemetry package to see database steps.",
      };
    case "ruby":
      return {
        install:
          "bundle add opentelemetry-sdk opentelemetry-exporter-otlp opentelemetry-instrumentation-all",
        env: otelEnv(keys),
        run: `# config/initializers/opentelemetry.rb (Rails) or at startup:
require "opentelemetry/sdk"
require "opentelemetry/exporter/otlp"
require "opentelemetry/instrumentation/all"
OpenTelemetry::SDK.configure { |c| c.use_all }`,
      };
  }
}

/** One step of the landing page's setup preview: a short name and the text to copy. */
export type LandingStep = {
  label: "Install" | "Point it at DevLens" | "Run" | "Add to your app";
  code: string;
};

/**
 * The landing page's "Connect your stack" preview: the same steps as the dashboard's picker,
 * in three parts, with placeholders where the project's keys go (they exist only after sign-up).
 * For Next.js, the third part is the two files that matter most (the server SDK and a route);
 * the full list is in the dashboard and the docs.
 */
export function landingSteps(backend: BackendId, origin: string): LandingStep[] {
  // The same placeholder for every stack: the visitor has no keys yet (Keys & settings, after
  // sign-up).
  const steps = otelSteps(backend, {
    origin,
    publicKey: "<your pk_ public key>",
    secretKey: "<your sk_ secret key>",
  });
  const chosen = BACKENDS.find((b) => b.id === backend)!;
  const third =
    backend === "nextjs"
      ? (steps.files ?? [])
          .filter((f) => f.path === "lib/devlens.ts" || f.path.startsWith("app/api/"))
          .map((f) => `// ${f.path}\n${f.code}`)
          .join("\n\n")
      : steps.run;
  return [
    { label: "Install", code: steps.install },
    { label: "Point it at DevLens", code: steps.env },
    { label: backend === "nextjs" || !chosen.zeroCode ? "Add to your app" : "Run", code: third },
  ];
}

/** Landing steps longer than this many lines open folded, with "Show all" for the rest. */
export const FOLD_OVER = 10;

/**
 * Where a long landing step is cut: at the last blank line (a file or paragraph boundary) among
 * lines 3–8, so the preview never stops mid-thought; otherwise after line 8.
 */
export function foldAt(lines: string[]): number {
  for (let i = 8; i >= 3; i--) if (lines[i]?.trim() === "") return i;
  return 8;
}

/**
 * "Set up with your agent": the picker's steps for `backend`, written as a request an AI coding
 * agent can carry out in the developer's repository. The public key and this dashboard's address
 * are filled in. The secret key never is, even when the picker knows it: whatever goes into a
 * prompt is sent to the AI provider, so the agent leaves a placeholder and the developer pastes
 * the key into their environment file themselves.
 */
export function agentSetupPromptFor(backend: BackendId, keys: ConnectKeys): string {
  const chosen = BACKENDS.find((b) => b.id === backend)!;
  const steps = connectSteps(backend, { ...keys, secretKey: "<your sk_ secret key>" });
  const docs = `${keys.origin}/docs/${backend === "nextjs" ? "quickstart" : "other-languages"}`;
  const block = (code: string) => "```\n" + code + "\n```";
  const parts = [
    `Set up DevLens tracing in this project (backend: ${chosen.label}), so a failing request can be followed from the browser through the server to the database. DevLens runs at ${keys.origin}. Follow these steps; the full guide is ${docs}.`,
    `1. Install:\n${block(steps.install)}`,
    `2. Add these settings where this project keeps its environment variables (for example .env). Leave <your sk_ secret key> as it is: I'll paste the real key myself.\n${block(steps.env)}`,
    steps.files
      ? `3. Add the setup code, one file at a time:\n\n${steps.files.map((f) => `${f.path}: ${f.note}\n${block(f.code)}`).join("\n\n")}`
      : `3. ${chosen.zeroCode ? "Start the app like this:" : "Add this setup code:"}\n${block(steps.run)}`,
    ...(steps.note ? [`Note: ${steps.note}`] : []),
    ...(steps.browser
      ? [
          `4. If this project has a web frontend, record the browser too, so the click that started a request joins its trace:\n${block(steps.browser.install)}\n${block(steps.browser.code)}`,
        ]
      : []),
    "Rules: keep the DevLens keys in environment variables, never in code, and never commit the secret key. Don't change how the application behaves. Tell me which files you changed and how to run the app to see the first trace.",
  ];
  return parts.join("\n\n");
}
