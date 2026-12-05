/**
 * Where the seeded "Demo" project expects its spans from, and which repository its source links
 * point at (Tasks 7 and 11). Read from the environment so the same seed works locally and in
 * production:
 *
 * - `DEMO_ORIGIN`: the demo app's origin(s), comma-separated. Default `http://localhost:3001`.
 *   In production, the deployed demo's URL; otherwise the dashboard rejects every browser span.
 * - `DEMO_REPO_URL`: the GitHub repo for source links. Default: the team's repository.
 *
 * Kept apart from seed.ts (which runs on import) so it can be unit-tested. `createProject`
 * still normalizes the origins and validates the repo URL.
 */
export function demoSeedSettings(env: Record<string, string | undefined>): {
  origins: string[];
  repoUrl: string;
} {
  const origins = (env.DEMO_ORIGIN ?? "http://localhost:3001")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  // Set but empty (e.g. `DEMO_ORIGIN=""` in a deploy setting) would allow no origins at all, so the
  // dashboard would reject every browser span from the demo. Falling back to localhost would be
  // just as wrong in production, so stop and say what to set.
  if (origins.length === 0)
    throw new Error(
      "DEMO_ORIGIN is empty. Set it to the demo app's origin, e.g. https://demo.devlenshq.dev",
    );
  return { origins, repoUrl: env.DEMO_REPO_URL ?? "https://github.com/Burkifa23/DevLens" };
}
