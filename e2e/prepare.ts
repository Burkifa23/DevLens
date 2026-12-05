/**
 * Prepares a clean world for the end-to-end tests (Task 11). Run by `pnpm e2e` before Playwright,
 * from apps/dashboard (so `@/` imports and its packages resolve):
 *
 * 1. Points everything at the dashboard's `*_test` database (the same guard as the unit tests),
 *    applies migrations and wipes it.
 * 2. Creates a login user and a "Demo" project whose allowed origins are the e2e demo (port 3101),
 *    the cross-origin fixture page (port 3102) and the Python OpenTelemetry fixture (port 3104).
 * 3. Writes e2e/.state.json (gitignored): the keys and login the Playwright config and tests need.
 *
 * Ports 3100/3101, not 3000/3001, so e2e never reuses a developer's running dev servers, which
 * point at the development database.
 */
import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { testDatabaseUrl } from "../apps/dashboard/test/test-db-url";

const dashboardDir = path.join(__dirname, "..", "apps", "dashboard");
export const E2E = {
  dashboard: "http://localhost:3100",
  demo: "http://localhost:3101",
  fixtureApp: "http://localhost:3102", // cross-origin fixture page (e2e/fixtures/server.mts)
  fixtureApi: "http://localhost:3103",
  pythonApp: "http://localhost:3104", // the OpenTelemetry Python fixture (e2e/otlp.spec.ts)
  email: "e2e@devlens.test",
  password: "e2e-password-not-a-secret",
};

async function main() {
  const url = testDatabaseUrl();
  // As in vitest.config.ts: the Prisma CLI wants sslmode=require, the pg driver verify-full.
  process.env.DIRECT_URL = url;
  process.env.DATABASE_URL = url.replace("sslmode=require", "sslmode=verify-full");
  // On Windows, node_modules/.bin holds a `prisma.cmd` script shim rather than a program, and
  // Node can only start .cmd files through a shell. The arguments are fixed, so the shell is safe.
  // The path is relative to `cwd` there, because the shell would split an absolute path at any
  // space in the folder names (e.g. "C:\Users\Joy Addy\...").
  const windows = process.platform === "win32";
  const prismaCli = windows
    ? path.join("node_modules", ".bin", "prisma.cmd")
    : path.join(dashboardDir, "node_modules", ".bin", "prisma");
  execFileSync(prismaCli, ["migrate", "deploy"], {
    cwd: dashboardDir,
    stdio: "inherit",
    shell: windows,
  });

  // Imported only now, so the Prisma client is created with the test database URL.
  const { prisma } = await import("../apps/dashboard/lib/db");
  const { createProject } = await import("../apps/dashboard/lib/projects");
  const bcrypt = createRequire(path.join(dashboardDir, "package.json"))(
    "bcryptjs",
  ) as typeof import("bcryptjs");

  // The dashboard writes account emails here instead of sending them (EMAIL_OUTBOX_DIR); start
  // empty.
  rmSync(path.join(__dirname, ".email-outbox"), { recursive: true, force: true });
  try {
    await prisma.$executeRaw`TRUNCATE TABLE "Span", "Project", "User" CASCADE`;
    const user = await prisma.user.create({
      // Low cost: test-only account.
      data: { email: E2E.email, passwordHash: await bcrypt.hash(E2E.password, 4) },
    });
    const { project, secretKey } = await createProject(
      user.id,
      "Demo",
      [E2E.demo, E2E.fixtureApp, E2E.pythonApp],
      "https://github.com/Burkifa23/DevLens",
    );
    // A second project for the ingest-limit measurement, so its burst can't use up Demo's budget.
    const load = await createProject(user.id, "Load", []);
    writeFileSync(
      path.join(__dirname, ".state.json"),
      JSON.stringify(
        {
          ...E2E,
          projectId: project.id,
          publicKey: project.publicKey,
          secretKey,
          loadSecretKey: load.secretKey,
          databaseUrl: url,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    console.log(`e2e: prepared project ${project.id} in the test database`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
