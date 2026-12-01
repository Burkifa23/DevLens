import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyField } from "@/components/copy-button";
import { ConnectBackend } from "@/components/connect-backend";
import { SettingsSection } from "@/components/settings-section";
import { getOwnedProject } from "@/lib/projects";
import { requestOrigin } from "@/lib/request-origin";
import { requireUserId } from "@/lib/session";
import { ReadTokenCard } from "./read-token-card";

export const metadata: Metadata = { title: "Project settings" };

/**
 * /projects/[projectId]/settings — keys and setup for one project.
 *
 * A project the user doesn't own gives the same 404 as one that doesn't exist,
 * so the page never confirms that someone else's project id is real.
 */
export default async function ProjectSettingsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const userId = await requireUserId();
  const { projectId } = await params;
  const project = await getOwnedProject(userId, projectId);
  if (!project) notFound();

  // The address this page is being viewed on, for the MCP setup command and the env snippet.
  const origin = await requestOrigin();

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-10">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/projects" className="hover:text-foreground">
          Projects
        </Link>{" "}
        /{" "}
        <Link href={`/projects/${project.id}`} className="hover:text-foreground">
          {project.name}
        </Link>{" "}
        / <span className="text-foreground">Keys &amp; settings</span>
      </nav>
      <h1 className="text-2xl font-semibold tracking-tight">{project.name}: keys &amp; settings</h1>

      {/* Ordered by what you need first: connect the app, connect the agent, then the reference details. */}
      <div>
        <SettingsSection
          title="Connect a backend"
          description="Choose your stack for the exact setup, with this project's public key and this dashboard's address filled in. The secret key was shown once, when you created the project."
        >
          <ConnectBackend keys={{ origin, publicKey: project.publicKey }} />
        </SettingsSection>

        <ReadTokenCard projectId={project.id} hasToken={project.readTokenHash !== null} origin={origin} />

        <SettingsSection
          title="API keys"
          description="The public key goes in browser code. The secret key was shown once, when you created the project; only its hash is stored, so it cannot be shown again."
        >
          <div className="grid gap-1">
            <span className="font-medium">Public key</span>
            <KeyField value={project.publicKey} label="Copy public key" />
          </div>
          <div className="grid gap-1">
            <span className="font-medium">Secret key</span>
            <p className="text-muted-foreground">Hidden. Lost it? Create a new project for now.</p>
          </div>
        </SettingsSection>

        <SettingsSection title="Allowed origins" description="Browsers on these sites may send spans with the public key.">
          {project.allowedOrigins.length === 0 ? (
            <p className="text-muted-foreground">None: the public key can&apos;t be used from any browser yet.</p>
          ) : (
            <ul className="grid gap-1 font-mono">
              {project.allowedOrigins.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          )}
        </SettingsSection>

        <SettingsSection title="Source links" description="Used to link failing spans to the exact line on GitHub.">
          {project.repoUrl ? (
            // Safe to render as a link: createProject only accepts https://github.com/owner/repo.
            <a href={project.repoUrl} target="_blank" rel="noopener noreferrer" className="font-mono underline underline-offset-4">
              {project.repoUrl}
            </a>
          ) : (
            <p className="text-muted-foreground">No repository set.</p>
          )}
        </SettingsSection>
      </div>
    </main>
  );
}
