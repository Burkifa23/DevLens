import type { Metadata } from "next";

/**
 * The documentation's pages, in reading order. One list drives the sidebar, the
 * previous/next links at the bottom of each page and the tests, so adding a page is one line.
 */
export type DocPage = { href: string; title: string; summary: string };

export const DOCS: readonly DocPage[] = [
  {
    href: "/docs",
    title: "Overview",
    summary: "What DevLens records, and how a click becomes a trace.",
  },
  {
    href: "/docs/quickstart",
    title: "Quickstart",
    summary: "Connect your app, in any language, and record your first trace.",
  },
  {
    href: "/docs/other-languages",
    title: "Connect a backend",
    summary: "Send traces from Python, Java, .NET, Go, PHP, Ruby and more with OpenTelemetry.",
  },
  {
    href: "/docs/reading-a-trace",
    title: "Reading a trace",
    summary: "The trace list, the graph, the walk-through and the timeline.",
  },
  {
    href: "/docs/ai-agents",
    title: "Handing off to AI",
    summary: "Copy the context, or let your agent fetch it over MCP.",
  },
  {
    href: "/docs/security",
    title: "Security and privacy",
    summary: "Keys, what is stored, and what never is.",
  },
  {
    href: "/docs/troubleshooting",
    title: "Troubleshooting",
    summary: "No traces, unlinked spans, missing source lines.",
  },
];

/**
 * The pages before and after `href` in reading order (null at either end, or for an unknown page).
 */
export function docNeighbours(href: string): { prev: DocPage | null; next: DocPage | null } {
  const i = DOCS.findIndex((d) => d.href === href);
  if (i === -1) return { prev: null, next: null };
  return { prev: DOCS[i - 1] ?? null, next: DOCS[i + 1] ?? null };
}

/**
 * A docs page's metadata from its entry above: the title, the summary as the search-result
 * description, and the page's own canonical URL. Throws for a page missing from `DOCS`, so a new
 * page can't ship without a summary.
 */
export function docMetadata(href: string): Metadata {
  const doc = DOCS.find((d) => d.href === href);
  if (!doc) throw new Error(`${href} is not in DOCS (lib/docs-nav.ts)`);
  return {
    title: href === "/docs" ? "Docs" : `${doc.title} · Docs`,
    description: doc.summary,
    alternates: { canonical: href },
  };
}
