import Link from "next/link";
import { auth } from "@/auth";
import { AskAgent } from "@/components/ask-agent";
import { CopyButton } from "@/components/copy-button";
import { StackConnect } from "@/components/stack-connect";
import { StackLogo, type StackSlug } from "@/components/stack-logos";
import { TraceExplorer } from "@/components/trace-explorer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { demoTrace } from "@/lib/demo-trace";
import { agentSetupPrompt, claudeCodeCommand } from "@/lib/mcp-setup";
import { requestOrigin } from "@/lib/request-origin";

/** The three "how it works" steps under the hero. */
const HOW_IT_WORKS = [
  {
    title: "Instrument your app",
    text: "Add the browser SDK, and the server SDK for Next.js or OpenTelemetry for any other backend. Each click, request, function and query becomes a step in one trace.",
  },
  {
    title: "See the failing path",
    text: "Open a failed trace: Browser, Server and Database lanes show the journey, and Walk through explains each step in plain words.",
  },
  {
    title: "Hand it to your agent",
    text: "Copy the failing path as context for your AI coding agent, or let the agent fetch failing traces itself through the DevLens MCP server, a plug-in your agent can call.",
  },
];

/**
 * Home page. The hero says what DevLens does and shows it: the real explorer on a sample failing
 * trace (the same one as /demo), fully interactive, with its walk-through replaying on a loop
 * until the visitor clicks anything or presses Stop (never under reduced motion). Signed-out visitors get two paths side by side:
 * "Try the demo" (no account) and "Use it on your project" (sign up). Signed-in users get a
 * link to their projects instead. "Ask your agent" copies a setup request for an AI agent.
 *
 * Below: how it works, the real setup for each stack (Connect your stack), and the MCP server
 * that lets an agent fetch failures itself (Hand it to your agent).
 */
export default async function Home() {
  const session = await auth();
  const origin = await requestOrigin(); // for the copyable setup text only, never for links in emails

  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-16 px-4 pt-8 pb-20 sm:pt-14">
        <section className="grid gap-10">
          <div className="grid max-w-3xl gap-5">
            <h1 className="font-heading text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
              Follow a failure from the click to the database.
            </h1>
            <p className="max-w-2xl text-lg text-muted-foreground">
              DevLens traces each request from the browser through your server to the database, points at the step
              that broke, and hands that evidence to your AI coding agent.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {session?.user ? (
                <Link href="/projects" className={buttonVariants({ size: "lg" })}>
                  Your projects
                </Link>
              ) : (
                <>
                  <Link href="/demo" className={buttonVariants({ size: "lg" })}>
                    Try the demo
                  </Link>
                  <Link href="/signup" className={buttonVariants({ variant: "outline", size: "lg" })}>
                    Use it on your project
                  </Link>
                </>
              )}
              <AskAgent prompt={agentSetupPrompt(origin)} />
            </div>
          </div>
          {/* The real explorer on the sample trace: click, inspect, switch views. Its walk-through
              plays on a loop until the visitor interacts or presses Stop. */}
          <TraceExplorer spans={demoTrace} sourceLinks={{}} contextUrl="" demo autoplay />
        </section>

        <section aria-labelledby="how-it-works" className="grid gap-6">
          <h2 id="how-it-works" className="text-2xl font-bold tracking-tight">
            How it works
          </h2>
          {/* A sequence, so it reads as one: numbered markers joined by a line, not three boxes. */}
          <ol className="grid gap-8 sm:grid-cols-3 sm:gap-6">
            {HOW_IT_WORKS.map((step, i) => (
              <li key={step.title} className="relative grid content-start gap-2">
                <span className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-foreground font-heading text-sm font-bold">
                    {i + 1}
                  </span>
                  {i < HOW_IT_WORKS.length - 1 && <span aria-hidden className="hidden h-px flex-1 bg-border sm:block" />}
                </span>
                <span className="font-heading text-lg font-semibold">{step.title}</span>
                <span className="text-sm leading-relaxed text-muted-foreground">{step.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <ConnectYourStack origin={origin} />

        <HandToAgent origin={origin} />
      </main>
    </>
  );
}

/** Frontends and databases, listed under the stack picker (which covers the backends). Names are text; logos are decorative. */
const ALSO_WORKS_WITH: Array<{ layer: string; items: Array<{ slug: StackSlug; name: string }>; note: string }> = [
  {
    layer: "Frontend",
    items: [
      { slug: "nextdotjs", name: "Next.js" },
      { slug: "react", name: "React" },
      { slug: "vuedotjs", name: "Vue" },
      { slug: "svelte", name: "Svelte" },
    ],
    note: "or any web app: the browser SDK is plain JavaScript.",
  },
  {
    layer: "Database",
    items: [
      { slug: "postgresql", name: "PostgreSQL" },
      { slug: "mysql", name: "MySQL" },
      { slug: "sqlite", name: "SQLite" },
      { slug: "mongodb", name: "MongoDB" },
      { slug: "prisma", name: "Prisma" },
    ],
    note: "Prisma through the DevLens SDK; the others through OpenTelemetry's instrumentation for your language.",
  },
];

/**
 * "Connect your stack in minutes": the real setup for each backend, right on the page (in the
 * spirit of an API's "integrate this morning" block), then the frontends and databases it covers.
 */
function ConnectYourStack({ origin }: { origin: string }) {
  return (
    <section aria-labelledby="connect" className="grid gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="connect" className="text-2xl font-bold tracking-tight">
          Connect your stack in minutes
        </h2>
        <Link href="/docs/other-languages" className="text-sm font-medium underline underline-offset-4">
          Full setup guide
        </Link>
      </div>
      <p className="max-w-2xl text-muted-foreground">
        Next.js through the DevLens SDKs. Every other backend through OpenTelemetry, the open standard for tracing,
        mostly with no code changes. After sign-up, your project&apos;s keys are filled in for you.
      </p>
      <StackConnect origin={origin} />
      <dl className="grid gap-4 pt-2 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-8">
        {ALSO_WORKS_WITH.map((row) => (
          <div key={row.layer} className="contents">
            <dt className="text-sm font-semibold">{row.layer}</dt>
            <dd className="grid gap-1.5">
              <ul className="flex flex-wrap gap-x-5 gap-y-2">
                {row.items.map((item) => (
                  <li key={item.name} className="flex items-center gap-2 text-sm font-medium">
                    <StackLogo slug={item.slug} className="size-4 shrink-0" />
                    {item.name}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">{row.note}</p>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * "Hand it to your agent": the DevLens MCP server, with the one command that adds it to Claude
 * Code, and an example session on the demo trace using its real tools. The terminal is the one
 * dark surface on the page, in both themes, because that is what a terminal looks like.
 */
function HandToAgent({ origin }: { origin: string }) {
  const command = claudeCodeCommand(origin, "<your rt_ read token>");
  return (
    <section aria-labelledby="agent" className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-start">
      <div className="grid min-w-0 gap-4">
        <h2 id="agent" className="text-2xl font-bold tracking-tight">
          Hand it to your agent
        </h2>
        <p className="text-muted-foreground">
          Your AI coding agent can list the failing traces, read the failing path and open it in your browser, through
          the DevLens MCP server. It only reads: it can never change your project.
        </p>
        <div className="grid min-w-0 gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Claude Code</span>
            <CopyButton value={command} label="Copy the Claude Code command" short="Copy" />
          </div>
          <pre className="min-w-0 rounded-md bg-muted p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{command}</pre>
        </div>
        <p className="text-sm text-muted-foreground">
          Cursor, VS Code, Claude Desktop and other MCP clients take{" "}
          <Link href="/docs/ai-agents" className="font-medium text-foreground underline underline-offset-4">
            one config entry
          </Link>
          . The read token comes from your project&apos;s Keys &amp; settings.
        </p>
      </div>
      <figure className="grid min-w-0 gap-2">
        <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 text-neutral-100 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.35)]">
          <div className="border-b border-neutral-800 px-4 py-2.5 font-mono text-xs text-neutral-400">claude</div>
          <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            <span className="text-neutral-400">&gt; </span>Why does sign-up fail for some users?{"\n\n"}
            <span className="text-neutral-400">devlens · </span>list_failed_traces{"\n"}
            <span className="text-neutral-400">  Submit registration · DemoUser.create P2002 · 2 min ago</span>{"\n\n"}
            <span className="text-neutral-400">devlens · </span>get_trace_context{"\n"}
            <span className="text-neutral-400">  Root cause: DemoUser.create failed with P2002 (unique{"\n"}  constraint on email) at services/registration.ts:14</span>{"\n\n"}
            The email is already registered. registration.ts:14 creates{"\n"}the user without checking first: I&apos;ll catch P2002 there{"\n"}and return 409 with a clear message.
          </pre>
        </div>
        <figcaption className="text-sm text-muted-foreground">An example session on the demo trace.</figcaption>
      </figure>
    </section>
  );
}
