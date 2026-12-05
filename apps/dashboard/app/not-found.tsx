import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { MissingPath } from "@/components/missing-path";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Page not found" };

/**
 * Shown for any unknown URL, and when a project or trace doesn't exist or isn't yours (the
 * pages call `notFound()` for both, so they never reveal which). It reads like a failed trace:
 * "Broke at /the/address · 404", then plain words and two ways on.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Wordmark />
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Nothing here</h1>
        <MissingPath />
        <p className="text-muted-foreground">
          It may never have existed, or it belongs to another account: DevLens shows both the same
          way, so it never reveals someone else&apos;s project.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/projects" className={buttonVariants()}>
          Your projects
        </Link>
        <Link href="/demo" className={buttonVariants({ variant: "outline" })}>
          Try the demo
        </Link>
      </div>
    </main>
  );
}
