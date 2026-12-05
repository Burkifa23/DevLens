import type { Metadata } from "next";
import Link from "next/link";
import { SettingsSection } from "@/components/settings-section";
import { listProjects } from "@/lib/projects";
import { requireUserId } from "@/lib/session";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { failedTraceCounts, lastTraceTimes } from "@/lib/traces";
import { formatDate, formatRelative, formatTime } from "@/lib/format";
import { CreateProjectForm } from "./create-project-form";

export const metadata: Metadata = { title: "Projects" };

/**
 * /projects — the signed-in user's projects, each with how many traces failed in the last
 * 24 hours (the reason to open it), plus the form to create one.
 */
export default async function ProjectsPage() {
  const userId = await requireUserId();
  const projects = await listProjects(userId);
  const failed = await failedTraceCounts(projects.map((p) => p.id)); // the last 24 hours
  const lastTrace = await lastTraceTimes(projects.map((p) => p.id));

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-4 py-10">
      <VerifyEmailBanner userId={userId} />
      <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>

      <section aria-labelledby="your-projects" className="grid gap-3">
        <h2 id="your-projects" className="sr-only">
          Your projects
        </h2>
        {projects.length === 0 ? (
          <p className="text-muted-foreground">
            No projects yet. Create one below to get your API keys.
          </p>
        ) : (
          <ul className="grid gap-3">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}`}
                  className="flex flex-col gap-1 rounded-lg border p-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <FailedRecently count={failed.get(p.id) ?? 0} />
                    <span>
                      {lastTrace.has(p.id) ? (
                        <>
                          Last trace{" "}
                          <time
                            dateTime={lastTrace.get(p.id)!.toISOString()}
                            title={formatTime(lastTrace.get(p.id)!)}
                          >
                            {formatRelative(lastTrace.get(p.id)!)}
                          </time>
                        </>
                      ) : (
                        "No traces yet"
                      )}
                    </span>
                    <time dateTime={p.createdAt.toISOString()}>
                      Created {formatDate(p.createdAt)}
                    </time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SettingsSection title="New project" description="One project per app you want to trace.">
        <div className="max-w-xl">
          <CreateProjectForm />
        </div>
      </SettingsSection>
    </main>
  );
}

/**
 * "3 failed in 24 h" as a red chip (the same chip as "Failed" in the trace list), or a quiet "No
 * failures in 24 h".
 */
function FailedRecently({ count }: { count: number }) {
  return count > 0 ? (
    <span className="rounded-md bg-status-error/15 px-1.5 py-0.5 text-xs font-medium text-status-error">
      {count} failed in 24 h
    </span>
  ) : (
    <span>No failures in 24 h</span>
  );
}
