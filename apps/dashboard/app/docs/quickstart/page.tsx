import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { ConnectBackend } from "@/components/connect-backend";
import { CodeBlock } from "@/components/setup-snippets";
import { requestOrigin } from "@/lib/request-origin";

export const metadata: Metadata = docMetadata("/docs/quickstart");

/** `configure` with the deployed commit, which source links need. */
const COMMIT_SNIPPET = `configure({
  endpoint,
  secretKey,
  repoRoot: path.resolve(process.cwd()),
  commitSha: process.env.RENDER_GIT_COMMIT, // or VERCEL_GIT_COMMIT_SHA, or your CI's commit
});`;

/**
 * The same span helper the instrumented demo app uses: wrap a service call to see it as its own
 * step.
 */
const SPAN_SNIPPET = `import { span } from "@devlenshq/sdk-node";

// Inside a route wrapped with withDevLens:
await span("RegistrationService.registerUser", () => registerUser(input));`;

/**
 * /docs/quickstart: from no account to a first trace, for any stack. The setup is the same
 * "Connect a backend" picker the app shows (lib/connect-backends.ts), so the two can't drift.
 */
export default async function Quickstart() {
  const origin = await requestOrigin();
  return (
    <DocPage
      href="/docs/quickstart"
      title="Quickstart"
      lead="Connect your app in about ten minutes, whatever its backend is written in: create a project, choose your stack, and paste its setup."
    >
      <H2 id="create-a-project">1. Create a project</H2>
      <p>
        <Link href="/signup">Sign up</Link>, open <strong>Projects</strong> and create one project
        per app. Give it:
      </p>
      <ul>
        <li>
          <strong>Allowed origins</strong>: the addresses your app runs on, one per line, for
          example <code>http://localhost:3000</code> and your production URL. Only browsers on these
          sites can send spans with the public key.
        </li>
        <li>
          <strong>GitHub repository</strong> (optional): lets the dashboard link a failing span to
          the exact line of code.
        </li>
      </ul>
      <p>
        You then see two keys. The <strong>public key</strong> (<code>pk_…</code>) goes in browser
        code. The <strong>secret key</strong> (<code>sk_…</code>) is shown once: copy it now, it is
        stored only as a hash.
      </p>

      <H2 id="connect">2. Connect your stack</H2>
      <p>
        Choose what your backend is written in. Next.js apps use the DevLens SDKs, which record the
        browser, the server and Prisma queries. Every other backend uses OpenTelemetry, the industry
        standard, and for most languages that needs no code changes (see{" "}
        <Link href="/docs/other-languages">Connect a backend</Link>). The same picker appears in
        your project with its keys filled in.
      </p>
      <ConnectBackend keys={{ origin, publicKey: "pk_…" }} />
      <p>
        Keep the secret key on the server: never in browser code, and in Next.js never in a variable
        starting with <code>NEXT_PUBLIC_</code>, which Next.js ships to the browser.
      </p>

      <H2 id="first-trace">3. Record your first trace</H2>
      <p>
        Run your app and use it. Open the project in DevLens: the trace list updates by itself, and
        new traces appear within a few seconds. Make something fail (submit a form twice, for
        example) to see a failing trace with its root cause.
      </p>

      <H2 id="nextjs">Next.js: going further</H2>
      <p>
        To see a service function as its own step in the graph, wrap the call with <code>span</code>
        :
      </p>
      <CodeBlock code={SPAN_SNIPPET} label="A function span" />
      <p>
        For <code>file:line</code> locations in your TypeScript files rather than compiled output,
        start Node with <code>NODE_OPTIONS=--enable-source-maps</code>, in development and in
        production. Instrumented routes must use the Node.js runtime, not Edge.
      </p>

      <h3 id="source-links" className="scroll-mt-6">
        Links to the exact line on GitHub
      </h3>
      <p>
        If you gave the project a GitHub repository, also pass <code>configure</code> the commit
        your server is running, as a full 40-character SHA. Hosts usually provide it, for example{" "}
        <code>RENDER_GIT_COMMIT</code> on Render or <code>VERCEL_GIT_COMMIT_SHA</code> on Vercel:
      </p>
      <CodeBlock code={COMMIT_SNIPPET} label="Commit for source links" />
      <p>
        Links are only built for spans your server sent with the secret key, never for browser
        spans. With OpenTelemetry, set <code>devlens.commit_sha</code> instead (see{" "}
        <Link href="/docs/other-languages#setup">Other languages</Link>).
      </p>

      <H2 id="names">Naming things</H2>
      <p>
        In any language, use <strong>fixed names</strong> for actions, routes and spans, such as{" "}
        <code>&quot;Submit registration&quot;</code> or <code>&quot;POST /api/register&quot;</code>,
        never names built from user input like <code>{"`register ${email}`"}</code>. Names are
        stored, and DevLens redacts personal data only on a best-effort basis. See{" "}
        <Link href="/docs/security">Security and privacy</Link>.
      </p>
    </DocPage>
  );
}
