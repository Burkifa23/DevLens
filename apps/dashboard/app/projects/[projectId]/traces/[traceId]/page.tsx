import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { notFound } from "next/navigation";
import type { StoredSpan } from "@devlenshq/shared";
import { CopyButton } from "@/components/copy-button";
import { FailureVerdict } from "@/components/failure-verdict";
import { TraceExplorer } from "@/components/trace-explorer";
import { sourceUrl } from "@/lib/context";
import { getOwnedProject } from "@/lib/projects";
import { requireUserId } from "@/lib/session";
import { traceRoot } from "@/lib/trace-graph";
import { adjacentFailures, getTraceSpans } from "@/lib/traces";

export const metadata: Metadata = { title: "Trace" };

/**
 * /projects/[projectId]/traces/[traceId]: the trace explorer for one trace.
 *
 * Runs on the server: it checks the session and project ownership (someone else's project or
 * an unknown trace gives the same 404), loads the trace, and builds the inspector's GitHub
 * source links with the same `sourceUrl` helper the export uses. Links are built only for
 * `server-secret` spans, because anyone with the public key can claim any file and line.
 * "Newer failure" / "Older failure" link to the neighbouring failed traces (`adjacentFailures`).
 */
export default async function TracePage({
  params,
}: {
  params: Promise<{ projectId: string; traceId: string }>;
}) {
  const userId = await requireUserId();
  const { projectId, traceId } = await params;
  const project = await getOwnedProject(userId, projectId);
  if (!project) notFound();

  const spans = await getTraceSpans(project.id, traceId);
  if (spans.length === 0) notFound();

  const sourceLinks: Record<string, string> = {};
  for (const span of spans) {
    if (span.ingestSource !== "server-secret") continue;
    const sha = span.attributes.commitSha;
    const link = sourceUrl(project.repoUrl, typeof sha === "string" ? sha : undefined, span.source);
    if (link) sourceLinks[span.id] = link;
  }

  const start = (s: StoredSpan) => Date.parse(s.startTime);
  const root = traceRoot(spans);
  const durationMs =
    Math.max(...spans.map((s) => start(s) + s.durationMs)) - Math.min(...spans.map(start));
  const failed = spans.some((s) => s.status === "error");
  // Step through failures one after another without going back to the list.
  const { newer, older } = await adjacentFailures(project.id, traceId);
  const traceHref = (id: string) => `/projects/${project.id}/traces/${id}`;

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <Link href="/projects" className="hover:text-foreground">
            Projects
          </Link>{" "}
          /{" "}
          <Link href={`/projects/${project.id}`} className="hover:text-foreground">
            {project.name}
          </Link>{" "}
          / <span className="text-foreground">Trace</span>
        </nav>
        {(newer || older) && (
          <nav aria-label="Other failures" className="flex items-center gap-4 text-sm">
            {newer && (
              <Link
                href={traceHref(newer)}
                className="inline-flex items-center gap-1 no-underline hover:underline"
              >
                <ChevronLeft aria-hidden className="size-4" /> Newer failure
              </Link>
            )}
            {older && (
              <Link
                href={traceHref(older)}
                className="inline-flex items-center gap-1 no-underline hover:underline"
              >
                Older failure <ChevronRight aria-hidden className="size-4" />
              </Link>
            )}
          </nav>
        )}
      </div>
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
          {root.name}
        </h1>
        <FailureVerdict spans={spans} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            {failed ? "Failed" : "OK"} · {spans.length} spans · {durationMs} ms
          </span>
          {/* The id is for pasting into tools and tickets, not for reading: a copy button, not 32 hex digits. */}
          <CopyButton value={traceId} label="Copy trace ID" short="Trace ID" />
        </div>
      </header>
      <TraceExplorer
        spans={spans}
        sourceLinks={sourceLinks}
        contextUrl={`/api/projects/${encodeURIComponent(project.id)}/traces/${encodeURIComponent(traceId)}/context`}
      />
    </main>
  );
}
