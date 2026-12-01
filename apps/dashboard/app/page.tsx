import Link from "next/link";
import { auth } from "@/auth";
import { StackLogo, type StackSlug } from "@/components/stack-logos";
import { TraceExplorer } from "@/components/trace-explorer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { demoTrace } from "@/lib/demo-trace";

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
 * link to their projects and a log-out button instead.
 */
export default async function Home() {
  const session = await auth();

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
            </div>
          </div>
          {/* The real explorer on the sample trace: click, inspect, switch views. Its walk-through
              plays on a loop until the visitor interacts or presses Stop. */}
          <TraceExplorer spans={demoTrace} sourceLinks={{}} contextUrl="" demo autoplay />
        </section>

        <WorksWith />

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
      </main>
    </>
  );
}

/** What DevLens works with, by layer. The names are text (the logos are decorative), so it reads the same to everyone. */
const STACKS: Array<{ layer: string; items: Array<{ slug: StackSlug; name: string }>; note: string }> = [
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
    layer: "Backend",
    items: [
      { slug: "nextdotjs", name: "Next.js" },
      { slug: "nodedotjs", name: "Node.js" },
      { slug: "python", name: "Python" },
      { slug: "openjdk", name: "Java" },
      { slug: "kotlin", name: "Kotlin" },
      { slug: "dotnet", name: ".NET" },
      { slug: "go", name: "Go" },
      { slug: "php", name: "PHP" },
      { slug: "ruby", name: "Ruby" },
    ],
    note: "Next.js through the DevLens SDK. Everything else through OpenTelemetry, the open standard for tracing that every major language supports, mostly with no code changes.",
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
    note: "Prisma through the DevLens SDK; these and other databases through OpenTelemetry's instrumentation for your language.",
  },
];

/**
 * "Works with your stack": the frontends, backend languages and databases DevLens supports, with
 * their logos, so a visitor can see at a glance whether it fits. Rows of names, not cards.
 */
function WorksWith() {
  return (
    <section aria-labelledby="works-with" className="grid gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="works-with" className="text-2xl font-bold tracking-tight">
          Works with your stack
        </h2>
        <Link href="/docs/other-languages" className="text-sm font-medium underline underline-offset-4">
          Connect a backend
        </Link>
      </div>
      <dl className="grid gap-6 border-t pt-6 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-8">
        {STACKS.map((row) => (
          <div key={row.layer} className="contents">
            <dt className="font-heading font-semibold">{row.layer}</dt>
            <dd className="grid gap-2">
              <ul className="flex flex-wrap gap-x-5 gap-y-3">
                {row.items.map((item) => (
                  <li key={item.name} className="flex items-center gap-2 text-sm font-medium">
                    <StackLogo slug={item.slug} className="size-5 shrink-0" />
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
