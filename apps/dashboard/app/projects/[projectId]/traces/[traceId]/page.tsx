import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { StoredSpan } from "@devlenshq/shared";
import { FailureVerdict } from "@/components/failure-verdict";
import { TraceExplorer } from "@/components/trace-explorer";
import { sourceUrl } from "@/lib/context";
import { getOwnedProject } from "@/lib/projects";
import { requireUserId } from "@/lib/session";
import { traceRoot } from "@/lib/trace-graph";
import { getTraceSpans } from "@/lib/traces";

export const metadata: Metadata = { title: "Trace" };

/**
 * /projects/[projectId]/traces/[traceId]: the trace explorer for one trace.
 *
 * Runs on the server: it checks the session and project ownership (someone else's project or
 * an unknown trace gives the same 404), loads the trace, and builds the inspector's GitHub
 * source links with the same `sourceUrl` helper the export uses. Links are built only for
 * `server-secret` spans, because anyone with the public key can claim any file and line.
 */
export default async function TracePage({ params }: { params: Promise<{ projectId: string; traceId: string }> }) {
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
  const durationMs = Math.max(...spans.map((s) => start(s) + s.durationMs)) - Math.min(...spans.map(start));
  const failed = spans.some((s) => s.status === "error");

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-4 px-4 py-8">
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
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{root.name}</h1>
        <FailureVerdict spans={spans} />
        <p className="text-xs text-muted-foreground">
          {failed ? "Failed" : "OK"} · {spans.length} spans · {durationMs} ms ·{" "}
          <span className="font-mono">{traceId}</span>
        </p>
      </header>
      <TraceExplorer
        spans={spans}
        sourceLinks={sourceLinks}
        contextUrl={`/api/projects/${encodeURIComponent(project.id)}/traces/${encodeURIComponent(traceId)}/context`}
      />
    </main>
  );
}
