// Creates the demo dashboard user and its "Demo" project (Task 7) for local development
// and the deployed demo. Run with `pnpm --filter dashboard db:seed`.
import bcrypt from "bcryptjs";
import { prisma } from "../lib/db";
import { createProject } from "../lib/projects";
import { demoSeedSettings } from "./seed-settings";

async function main() {
  const email = "demo@devlens.test";
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 10) {
    throw new Error("Set SEED_PASSWORD (at least 10 characters) before seeding.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash },
  });
  console.log(`Seeded ${email}`);

  // Only create the project once. The secret key is stored as a hash, so it can be printed
  // only at creation; re-running the seed must not silently replace keys the demo app uses.
  const existing = await prisma.project.findFirst({ where: { ownerId: user.id, name: "Demo" } });
  if (existing) {
    console.log(`Demo project already exists (public key ${existing.publicKey}).`);
    console.log(
      "Its secret key was shown only when it was created; create a new project to get a new one.",
    );
    return;
  }

  // The demo app's origin(s) (the only Origins allowed to send browser spans with the public key)
  // and the repo for GitHub source links: from DEMO_ORIGIN / DEMO_REPO_URL, local defaults
  // otherwise.
  const { origins, repoUrl } = demoSeedSettings(process.env);
  const { project, secretKey } = await createProject(user.id, "Demo", origins, repoUrl);
  console.log("Created Demo project. Put these in apps/demo-app/.env (shown once):");
  console.log(`NEXT_PUBLIC_DEVLENS_KEY="${project.publicKey}"`);
  console.log(`DEVLENS_SECRET_KEY="${secretKey}"`);
}

main().finally(() => prisma.$disconnect());
