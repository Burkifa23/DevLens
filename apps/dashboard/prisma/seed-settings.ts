/**
 * Where the seeded "Demo" project expects its spans from, and which repository its source links
 * point at (Tasks 7 and 11). Read from the environment so the same seed works locally and on Render:
 *
 * - `DEMO_ORIGIN`: the demo app's origin(s), comma-separated. Default `http://localhost:3001`.
 *   On Render, the deployed demo's URL; otherwise the dashboard rejects every browser span.
 * - `DEMO_REPO_URL`: the GitHub repo for source links. Default: the team's repository.
 *
 * Kept apart from seed.ts (which runs on import) so it can be unit-tested. `createProject`
 * still normalizes the origins and validates the repo URL.
 */
export function demoSeedSettings(env: Record<string, string | undefined>): { origins: string[]; repoUrl: string } {
  const origins = (env.DEMO_ORIGIN ?? "http://localhost:3001")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return { origins, repoUrl: env.DEMO_REPO_URL ?? "https://github.com/Burkifa23/DevLens" };
}
