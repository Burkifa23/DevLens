import type { Metadata } from "next";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { BROWSER_INIT_SNIPPET, CodeBlock, envSnippet, INSTALL_SNIPPET, NODE_INIT_SNIPPET } from "@/components/setup-snippets";
import { requestOrigin } from "@/lib/request-origin";

export const metadata: Metadata = { title: "Quickstart · Docs" };

/** `configure` with the deployed commit, which source links need. */
const COMMIT_SNIPPET = `configure({
  endpoint,
  secretKey,
  repoRoot: path.resolve(process.cwd()),
  commitSha: process.env.RENDER_GIT_COMMIT, // or VERCEL_GIT_COMMIT_SHA, or your CI's commit
});`;

/** The same span helper the instrumented demo app uses: wrap a service call to see it as its own step. */
const SPAN_SNIPPET = `import { span } from "@devlenshq/sdk-node";

// Inside a route wrapped with withDevLens:
await span("RegistrationService.registerUser", () => registerUser(input));`;

/**
 * /docs/quickstart: from no account to a first trace. The code is the same text the in-app
 * "Get your first trace" checklist shows (components/setup-snippets.tsx), so they can't drift.
 */
export default async function Quickstart() {
  const origin = await requestOrigin();
  return (
    <DocPage
      href="/docs/quickstart"
      title="Quickstart"
      lead="Connect a Next.js app in about ten minutes: create a project, add two packages and three environment variables, and wrap the code you want to see."
    >
      <H2 id="create-a-project">1. Create a project</H2>
      <p>
        <Link href="/signup">Sign up</Link>, open <strong>Projects</strong> and create one project per app. Give it:
      </p>
      <ul>
        <li>
          <strong>Allowed origins</strong>: the addresses your app runs on, one per line, for example{" "}
          <code>http://localhost:3000</code> and your production URL. Only browsers on these sites can send spans with
          the public key.
        </li>
        <li>
          <strong>GitHub repository</strong> (optional): lets the dashboard link a failing span to the exact line of
          code.
        </li>
      </ul>
      <p>
        You then see two keys. The <strong>public key</strong> (<code>pk_…</code>) goes in browser code. The{" "}
        <strong>secret key</strong> (<code>sk_…</code>) is shown once: copy it now, it is stored only as a hash.
      </p>

      <H2 id="environment">2. Add your keys</H2>
      <p>
        Put these in your app&apos;s environment, for example <code>.env.local</code>. Keep the secret key out of
        anything starting with <code>NEXT_PUBLIC_</code>, which Next.js ships to the browser.
      </p>
      <CodeBlock code={envSnippet("pk_…", origin)} label="Environment" />

      <H2 id="install">3. Install the SDKs</H2>
      <CodeBlock code={INSTALL_SNIPPET} label="Install" />
      <p>
        <code>@devlenshq/shared</code> comes along as a dependency. Both packages are ES modules with TypeScript
        types included.
      </p>

      <H2 id="browser">4. Record actions in the browser</H2>
      <p>
        Call <code>init</code> once, then wrap each user action that calls your API with <code>track</code>. Use the{" "}
        <code>fetch</code> that <code>track</code> hands you: the global <code>fetch</code> is not traced.
      </p>
      <CodeBlock code={BROWSER_INIT_SNIPPET} label="Browser setup" />

      <H2 id="server">5. Record the server and the database</H2>
      <p>
        Configure the server SDK once, wrap each route handler with <code>withDevLens</code> and your Prisma client
        with <code>instrumentPrisma</code>. Routes must use the Node.js runtime.
      </p>
      <CodeBlock code={NODE_INIT_SNIPPET} label="Server setup" />
      <p>To see a service function as its own step in the graph, wrap the call with <code>span</code>:</p>
      <CodeBlock code={SPAN_SNIPPET} label="A function span" />
      <p>
        For <code>file:line</code> locations in your TypeScript files rather than compiled output, start Node with{" "}
        <code>NODE_OPTIONS=--enable-source-maps</code>, in development and in production.
      </p>

      <h3 id="source-links" className="scroll-mt-6">Links to the exact line on GitHub</h3>
      <p>
        If you gave the project a GitHub repository, also pass the commit your server is running, as a full 40-character
        SHA. Hosts usually provide it, for example <code>RENDER_GIT_COMMIT</code> on Render or{" "}
        <code>VERCEL_GIT_COMMIT_SHA</code> on Vercel:
      </p>
      <CodeBlock code={COMMIT_SNIPPET} label="Commit for source links" />
      <p>Links are only built for spans your server sent with the secret key, never for browser spans.</p>
      <H2 id="first-trace">6. Record your first trace</H2>
      <p>
        Run your app and use it. Open the project in DevLens: the trace list updates by itself, and new traces appear
        within a few seconds. Make something fail (submit a form twice, for example) to see a failing trace with its
        root cause.
      </p>

      <H2 id="names">Naming things</H2>
      <p>
        Use <strong>fixed names</strong> for actions, routes and spans, such as <code>&quot;Submit registration&quot;</code>{" "}
        or <code>&quot;POST /api/register&quot;</code>, never names built from user input like{" "}
        <code>{"`register ${email}`"}</code>. Names are stored, and DevLens redacts personal data only on a best-effort
        basis. See <Link href="/docs/security">Security and privacy</Link>.
      </p>
    </DocPage>
  );
}
