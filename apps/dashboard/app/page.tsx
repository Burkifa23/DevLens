import Link from "next/link";
import { auth } from "@/auth";
import { TracePreview } from "@/components/trace-preview";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { demoTrace } from "@/lib/demo-trace";

/** The three "how it works" steps under the hero. */
const HOW_IT_WORKS = [
  {
    title: "Instrument your app",
    text: "Add the browser and server SDKs. Each click, request, function and Prisma query becomes a span in one trace.",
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
 * Home page. The hero says what DevLens does and shows it: a sample failing trace (the same one
 * as /demo) plays its walk-through once. Signed-out visitors get two paths side by side:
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
              DevLens traces each request from the browser through your Next.js server to the database, points at the step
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
          <TracePreview spans={demoTrace} />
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
      </main>
    </>
  );
}
