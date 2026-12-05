import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getOwnedProject } from "@/lib/projects";
import { requestOrigin } from "@/lib/request-origin";
import { requireUserId } from "@/lib/session";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { LiveRefresh } from "@/components/live-refresh";
import { FirstTraceChecklist } from "@/components/setup-snippets";
import { TraceTable } from "@/components/trace-table";
import { listFailureGroups, listTraces, traceVerdicts } from "@/lib/traces";
import { EmptyLanes } from "@/components/empty-lanes";
import { FailureGroups } from "@/components/failure-groups";

export const metadata: Metadata = { title: "Traces" };

const PAGE_SIZE = 50;

/** The list's filters, read from the URL so a filtered view can be bookmarked or shared. */
type Filters = { onlyErrors: boolean; grouped: boolean; q: string; before?: Date };

/** Reads the search params, ignoring anything malformed rather than erroring. */
function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const before = new Date(one(sp.before));
  return {
    onlyErrors: one(sp.errors) === "1",
    grouped: one(sp.view) === "grouped",
    q: one(sp.q).slice(0, 200),
    before: Number.isNaN(before.getTime()) ? undefined : before,
  };
}

/** Builds this page's URL for a set of filters (empty values are left out). */
function listHref(projectId: string, f: Filters): string {
  const params = new URLSearchParams();
  if (f.grouped) params.set("view", "grouped");
  else if (f.onlyErrors) params.set("errors", "1");
  if (f.q) params.set("q", f.q);
  if (f.before) params.set("before", f.before.toISOString());
  const query = params.toString();
  return `/projects/${projectId}${query ? `?${query}` : ""}`;
}

/**
 * /projects/[projectId] — the project's traces, newest first (Task 8).
 *
 * Views (All / Failed only / By failure), search and paging ("Older") are URL search params
 * handled by links and a plain GET form, so the page works without client
 * JavaScript. Another user's project gives the same 404 as a missing one.
 */
export default async function TraceListPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireUserId();
  const { projectId } = await params;
  const project = await getOwnedProject(userId, projectId);
  if (!project) notFound();

  const filters = readFilters(await searchParams);
  if (filters.grouped) return <GroupedView project={project} filters={filters} userId={userId} />;
  const traces = await listTraces(project.id, { ...filters, limit: PAGE_SIZE });
  // "What broke" for the failed rows, in one more query (OK rows need nothing).
  const verdicts = Object.fromEntries(
    await traceVerdicts(
      project.id,
      traces.filter((t) => t.hasError).map((t) => t.traceId),
    ),
  );
  const filtered = filters.onlyErrors || filters.q !== "" || filters.before !== undefined;
  // A full page means there may be older traces; an empty "Older" page then just shows the empty
  // state.
  const last = traces.at(-1);
  const olderHref =
    traces.length === PAGE_SIZE && last
      ? listHref(project.id, { ...filters, before: last.startTime })
      : null;

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-10">
      <ListTop project={project} filters={filters} filtered={filtered} userId={userId} />

      {traces.length === 0 ? (
        <EmptyState
          projectId={project.id}
          publicKey={project.publicKey}
          dashboardUrl={await requestOrigin()}
          filtered={filtered}
        />
      ) : (
        // Keyed by URL: Next 16 keeps client state across search-param navigations, so without
        // this, "Older", "Newest" or "Clear" would highlight (and announce) every row as new.
        <TraceTable
          key={listHref(project.id, filters)}
          projectId={project.id}
          traces={traces}
          verdicts={verdicts}
        />
      )}

      {(olderHref || filters.before) && (
        <nav aria-label="Pagination" className="flex gap-4 text-sm">
          {filters.before && (
            <Link
              href={listHref(project.id, { ...filters, before: undefined })}
              className="underline underline-offset-4"
            >
              Newest
            </Link>
          )}
          {olderHref && (
            <Link href={olderHref} className="underline underline-offset-4">
              Older
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}

/**
 * Shown when there are no rows: either nothing has been recorded yet, or nothing matches the
 * filters.
 */
function EmptyState({
  projectId,
  publicKey,
  dashboardUrl,
  filtered,
}: {
  projectId: string;
  publicKey: string;
  dashboardUrl: string;
  filtered: boolean;
}) {
  if (!filtered)
    return (
      <div className="grid gap-6">
        <EmptyLanes />
        <FirstTraceChecklist
          projectId={projectId}
          publicKey={publicKey}
          dashboardUrl={dashboardUrl}
        />
      </div>
    );
  return (
    <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      <p>No traces match these filters.</p>
    </div>
  );
}

/** The list's three views: every trace, failed traces, or failures grouped by what broke. */
const VIEWS: Array<{
  key: "all" | "failed" | "grouped";
  label: string;
  filters: Pick<Filters, "onlyErrors" | "grouped">;
}> = [
  { key: "all", label: "All", filters: { onlyErrors: false, grouped: false } },
  { key: "failed", label: "Failed only", filters: { onlyErrors: true, grouped: false } },
  { key: "grouped", label: "By failure", filters: { onlyErrors: false, grouped: true } },
];

/**
 * Breadcrumb, title, live updates, settings link, the view switch and search: shared by every view.
 */
function ListTop({
  project,
  filters,
  filtered,
  userId,
}: {
  project: { id: string; name: string };
  filters: Filters;
  filtered: boolean;
  userId: string;
}) {
  return (
    <>
      <VerifyEmailBanner userId={userId} />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/projects" className="underline underline-offset-4 hover:text-foreground">
          Projects
        </Link>{" "}
        / <span className="text-foreground">{project.name}</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {/* "Older" pages never gain new rows, so only the first page refreshes itself. */}
          <LiveRefresh firstPage={!filters.before} />
          <Link
            href={`/projects/${project.id}/settings`}
            className={buttonVariants({ variant: "outline" })}
          >
            Keys &amp; settings
          </Link>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        {/* One click, no Apply: each option is a link to the filtered URL (search text kept). */}
        <nav aria-label="Status filter" className="inline-flex rounded-lg border p-0.5 text-sm">
          {VIEWS.map((view) => {
            const current =
              view.key === (filters.grouped ? "grouped" : filters.onlyErrors ? "failed" : "all");
            return (
              <Link
                key={view.key}
                href={listHref(project.id, { ...filters, ...view.filters, before: undefined })}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? "rounded-md bg-primary px-3 py-1 text-primary-foreground no-underline max-sm:py-2.5"
                    : "rounded-md px-3 py-1 no-underline hover:bg-muted max-sm:py-2.5"
                }
              >
                {view.label}
              </Link>
            );
          })}
        </nav>
        {!filters.grouped && (
          <form
            method="get"
            action={`/projects/${project.id}`}
            className="flex flex-wrap items-center gap-3"
            role="search"
          >
            {filters.onlyErrors && <input type="hidden" name="errors" value="1" />}
            <label htmlFor="trace-search" className="sr-only">
              Search span names
            </label>
            <Input
              id="trace-search"
              type="search"
              name="q"
              defaultValue={filters.q}
              placeholder="Search span names, e.g. DemoUser.create"
              maxLength={200}
              className="w-full sm:w-80"
            />
            <button type="submit" className={buttonVariants({ variant: "outline" })}>
              Search
            </button>
            {filtered && (
              <Link
                href={`/projects/${project.id}`}
                className="text-sm underline underline-offset-4"
              >
                Clear
              </Link>
            )}
          </form>
        )}
      </div>
    </>
  );
}

/** The "By failure" view: recent failures grouped by root cause and code (`listFailureGroups`). */
async function GroupedView({
  project,
  filters,
  userId,
}: {
  project: { id: string; name: string };
  filters: Filters;
  userId: string;
}) {
  const groups = await listFailureGroups(project.id);
  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-10">
      <ListTop project={project} filters={filters} filtered={false} userId={userId} />
      <p className="text-sm text-muted-foreground">
        The latest 100 failed traces, grouped by what broke, most recent first.
      </p>
      <FailureGroups projectId={project.id} groups={groups} />
    </main>
  );
}
