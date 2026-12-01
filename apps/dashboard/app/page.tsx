import Link from "next/link";
import { auth, signOut } from "@/auth";
import { TracePreview } from "@/components/trace-preview";
import { Button, buttonVariants } from "@/components/ui/button";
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
    text: "Copy the failing path as context for your AI coding agent, or let it fetch traces itself through the DevLens MCP server.",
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

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-12 px-4 py-10 sm:py-16">
      <header className="flex items-center justify-between gap-4 text-sm">
        <span className="font-semibold tracking-tight">DevLens</span>
        {session?.user ? (
          <form action={logOut}>
            <Button type="submit" variant="ghost" size="sm">
              Log out
            </Button>
          </form>
        ) : (
          <Link href="/login" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Log in
          </Link>
        )}
      </header>

      <section className="grid gap-8">
        <div className="grid max-w-2xl gap-4">
          <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Follow a failure from the click to the database.
          </h1>
          <p className="text-lg text-muted-foreground">
            DevLens traces each request from the browser through your Next.js server to the database, points at the step
            that broke, and hands that evidence to your AI coding agent.
          </p>
          {session?.user ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/projects" className={buttonVariants()}>
                Your projects
              </Link>
              <span className="text-sm text-muted-foreground">Signed in as {session.user.email}</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link href="/demo" className={buttonVariants()}>
                Try the demo
              </Link>
              <Link href="/signup" className={buttonVariants({ variant: "outline" })}>
                Use it on your project
              </Link>
            </div>
          )}
        </div>
        <TracePreview spans={demoTrace} />
      </section>

      <section aria-labelledby="how-it-works" className="grid gap-4">
        <h2 id="how-it-works" className="text-lg font-semibold">
          How it works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {HOW_IT_WORKS.map((step, i) => (
            <li key={step.title} className="grid content-start gap-1 rounded-xl border p-4">
              <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
              <span className="font-medium">{step.title}</span>
              <span className="text-sm text-muted-foreground">{step.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
