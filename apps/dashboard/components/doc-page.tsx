import Link from "next/link";
import type { ReactNode } from "react";
import { docNeighbours } from "@/lib/docs-nav";

/**
 * One documentation page: the title and a one-paragraph lead, the body in the docs reading
 * style (`.docs-prose` in globals.css: a 70-character measure, spaced headings, styled code and
 * tables), then links to the previous and next page so the docs read front to back.
 */
export function DocPage({
  href,
  title,
  lead,
  children,
}: {
  href: string;
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  const { prev, next } = docNeighbours(href);
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8">
      <header className="grid gap-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="max-w-[38rem] text-lg text-muted-foreground">{lead}</p>
      </header>
      <div className="docs-prose grid-cols-1">{children}</div>
      {(prev || next) && (
        <nav
          aria-label="Previous and next page"
          className="grid gap-3 border-t pt-6 sm:grid-cols-2"
        >
          {prev ? (
            <Link
              href={prev.href}
              className="grid gap-0.5 rounded-lg border p-4 no-underline hover:bg-muted/50"
            >
              <span className="text-xs text-muted-foreground">Previous</span>
              <span className="font-medium">{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link
              href={next.href}
              className="grid gap-0.5 rounded-lg border p-4 text-right no-underline hover:bg-muted/50"
            >
              <span className="text-xs text-muted-foreground">Next</span>
              <span className="font-medium">{next.title}</span>
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}

/** A section heading with an id, so it can be linked to (`/docs/troubleshooting#no-traces`). */
export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-6">
      <a href={`#${id}`} className="no-underline hover:underline">
        {children}
      </a>
    </h2>
  );
}
