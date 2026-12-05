import { expect, test } from "vitest";
import {
  agentSetupPromptFor,
  BACKENDS,
  connectSteps,
  FOLD_OVER,
  foldAt,
  landingSteps,
} from "@/lib/connect-backends";

const ORIGIN = "https://devlens.example.com";
const PK = "pk_0123456789abcdef0123456789abcdef";
const SK = "sk_" + "a".repeat(32);

test("every backend is listed once, Next.js first (the DevLens SDK), then the OpenTelemetry ones", () => {
  const ids = BACKENDS.map((b) => b.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids[0]).toBe("nextjs");
  expect(ids).toEqual(
    expect.arrayContaining(["node", "python", "java", "dotnet", "go", "php", "ruby"]),
  );
});

test("OpenTelemetry backends send traces to this dashboard's OTLP endpoint, with the secret key", () => {
  for (const b of BACKENDS.filter((x) => x.id !== "nextjs")) {
    const { env } = connectSteps(b.id, { origin: ORIGIN, publicKey: PK, secretKey: SK });
    expect(env, b.id).toContain(
      `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="${ORIGIN}/api/otlp/v1/traces"`,
    );
    expect(env, b.id).toContain(`OTEL_EXPORTER_OTLP_TRACES_HEADERS="x-devlens-key=${SK}"`);
    expect(env, b.id).toContain('OTEL_EXPORTER_OTLP_TRACES_PROTOCOL="http/protobuf"');
    // Metrics and logs would otherwise be sent to a default collector that isn't there.
    expect(env, b.id).toContain('OTEL_METRICS_EXPORTER="none"');
    expect(env, b.id).not.toContain(PK); // the public key is for browsers only
  }
});

test("without the secret key (it is shown once), a clear placeholder is used, never a guess", () => {
  const { env } = connectSteps("python", { origin: ORIGIN, publicKey: PK });
  expect(env).toContain('x-devlens-key=<your sk_ secret key>"');
});

test("Next.js uses the DevLens SDKs: npm install, the env snippet and both setup snippets", () => {
  const steps = connectSteps("nextjs", { origin: ORIGIN, publicKey: PK, secretKey: SK });
  expect(steps.install).toBe("npm install @devlenshq/sdk-browser @devlenshq/sdk-node");
  expect(steps.env).toContain(`NEXT_PUBLIC_DEVLENS_ENDPOINT="${ORIGIN}/api/ingest"`);
  expect(steps.env).toContain(`DEVLENS_SECRET_KEY="${SK}"`);
  expect(steps.files?.map((f) => f.path)).toEqual([
    "app/devlens-init.tsx",
    "Any component where a user action calls your API",
    "lib/devlens.ts",
    "lib/db.ts",
    "app/api/…/route.ts (each route)",
  ]);
  // One file per block, each with its own copy: no block mixes two files.
  for (const f of steps.files!)
    expect(f.code.match(/^\/\/ (app|lib)\/[\w./-]+\.tsx?$/m), f.path).toBeNull();
  expect(steps.files!.find((f) => f.path.startsWith("app/api"))!.code).toContain("withDevLens");
});

test("zero-code languages say so; Go and Ruby say they need a few lines of code", () => {
  expect(connectSteps("python", { origin: ORIGIN, publicKey: PK }).run).toContain(
    "opentelemetry-instrument",
  );
  expect(connectSteps("java", { origin: ORIGIN, publicKey: PK }).run).toContain(
    "-javaagent:opentelemetry-javaagent.jar",
  );
  expect(connectSteps("node", { origin: ORIGIN, publicKey: PK }).run).toContain(
    "--require @opentelemetry/auto-instrumentations-node/register",
  );
  for (const id of ["python", "java", "dotnet", "node", "php"] as const)
    expect(BACKENDS.find((b) => b.id === id)!.zeroCode, id).toBe(true);
  for (const id of ["go", "ruby"] as const)
    expect(BACKENDS.find((b) => b.id === id)!.zeroCode, id).toBe(false);
});

test("OpenTelemetry variables are exported, so the app started from the same shell sees them", () => {
  const { env } = connectSteps("python", { origin: ORIGIN, publicKey: PK });
  for (const line of env.split("\n").filter((l) => !l.startsWith("#")))
    expect(line).toMatch(/^export OTEL_[A-Z_]+=".*"$/);
});

test("OpenTelemetry stacks also get the browser step: the browser SDK with the public key and this dashboard", () => {
  const steps = connectSteps("python", { origin: ORIGIN, publicKey: PK, secretKey: SK });
  expect(steps.browser?.install).toBe("npm install @devlenshq/sdk-browser");
  expect(steps.browser?.code).toContain(`endpoint: "${ORIGIN}/api/ingest"`);
  expect(steps.browser?.code).toContain(`publicKey: "${PK}"`);
  expect(steps.browser?.code).not.toContain(SK); // never the secret key in browser code
  // Already in its setup.
  expect(connectSteps("nextjs", { origin: ORIGIN, publicKey: PK }).browser).toBeUndefined();
});

test("landing steps: three short steps per stack, pointed at this dashboard, never with a real key", () => {
  for (const b of BACKENDS) {
    const steps = landingSteps(b.id, ORIGIN);
    expect(
      steps.map((s) => s.label),
      b.id,
    ).toEqual([
      "Install",
      "Point it at DevLens",
      b.id === "nextjs" || !b.zeroCode ? "Add to your app" : "Run",
    ]);
    expect(
      steps.every((s) => s.code.trim().length > 0),
      b.id,
    ).toBe(true);
    const all = steps.map((s) => s.code).join("\n");
    expect(all, b.id).not.toMatch(/sk_[0-9a-f]{32}/);
    expect(all, b.id).toContain(ORIGIN);
  }
  const next = landingSteps("nextjs", ORIGIN)
    .map((s) => s.code)
    .join("\n");
  expect(next).toContain("npm install @devlenshq/sdk-browser @devlenshq/sdk-node");
  expect(next).toContain("withDevLens");
  expect(landingSteps("python", ORIGIN)[2].code).toContain("opentelemetry-instrument");
});

test("landing steps: every stack names the secret key the same way, and says where it comes from", () => {
  for (const b of BACKENDS) {
    const env = landingSteps(b.id, ORIGIN)[1].code;
    expect(env, b.id).toContain("<your sk_ secret key>");
    expect(env, b.id).not.toContain("you copied when you created the project");
  }
});

test("long landing steps fold at a blank line, never mid-thought, and short ones don't fold", () => {
  const lines = [
    "// lib/devlens.ts",
    "import a",
    "import b",
    "",
    "const x = 1;",
    "const y = 2;",
    "// a comment",
    "if (x) {",
    "  go();",
    "}",
    "",
    "// route.ts",
    "export",
  ];
  expect(foldAt(lines)).toBe(3); // the last blank line between lines 3 and 8: after the imports
  expect(lines.length > FOLD_OVER).toBe(true);
  const noBlank = Array.from({ length: 12 }, (_, i) => `line ${i}`);
  expect(foldAt(noBlank)).toBe(8);
  for (const b of BACKENDS) {
    for (const s of landingSteps(b.id, ORIGIN)) {
      const ls = s.code.split("\n");
      if (ls.length <= FOLD_OVER) continue;
      const cut = foldAt(ls);
      expect(cut, `${b.id} ${s.label}`).toBeGreaterThanOrEqual(3);
      expect(ls[cut - 1]?.trim().endsWith("_"), `${b.id} ${s.label} cut mid-comment`).toBe(false);
    }
  }
});

test("the agent setup prompt carries the picker's exact steps for each stack, and never the real secret key", () => {
  for (const b of BACKENDS) {
    // Even right after creating the project.
    const keys = { origin: ORIGIN, publicKey: PK, secretKey: SK };
    const prompt = agentSetupPromptFor(b.id, keys);
    const steps = connectSteps(b.id, { origin: ORIGIN, publicKey: PK });
    expect(prompt, b.id).toContain(b.label);
    expect(prompt, b.id).toContain(steps.install);
    expect(prompt, b.id).not.toContain(SK);
    expect(prompt, b.id).toContain("<your sk_ secret key>");
    expect(prompt, b.id).toMatch(/never commit/i);
    expect(prompt, b.id).toContain(`${ORIGIN}/docs/`);
  }
  const next = agentSetupPromptFor("nextjs", { origin: ORIGIN, publicKey: PK });
  for (const path of ["app/devlens-init.tsx", "lib/devlens.ts", "lib/db.ts"])
    expect(next).toContain(path);
  expect(next).toContain(PK); // the public key is safe to share: it only lets a browser send spans
  const python = agentSetupPromptFor("python", { origin: ORIGIN, publicKey: PK });
  expect(python).toContain("opentelemetry-instrument");
  expect(python).toContain("@devlenshq/sdk-browser"); // the browser step, for OpenTelemetry stacks
});
