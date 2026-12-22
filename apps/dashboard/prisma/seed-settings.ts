/**
 * The seeded "Demo" project's allowed origins (`DEMO_ORIGIN`, comma-separated) and repository
 * (`DEMO_REPO_URL`). In production `DEMO_ORIGIN` must be the deployed demo, or every browser span
 * is rejected.
 *
 * Separate from seed.ts, which runs on import, so it can be tested.
 */
export function demoSeedSettings(env: Record<string, string | undefined>): {
  origins: string[];
  repoUrl: string;
} {
  const origins = (env.DEMO_ORIGIN ?? "http://localhost:3001")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  // Set but empty would allow no origins, and every browser span would be rejected.
  if (origins.length === 0)
    throw new Error(
      "DEMO_ORIGIN is empty. Set it to the demo app's origin, e.g. https://demo.devlenshq.dev",
    );
  return { origins, repoUrl: env.DEMO_REPO_URL ?? "https://github.com/Burkifa23/DevLens" };
}
