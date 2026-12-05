/**
 * Read tokens (Task 12): the credential an AI agent's MCP server uses to read one project's traces.
 *
 * A project now has three credentials, each for one job:
 * - `pk_` public key: browsers send spans (write, browser kind only).
 * - `sk_` secret key: servers send spans (write).
 * - `rt_` read token: agents read traces (read only, this project only).
 *
 * Like the secret key, the read token is stored only as its SHA-256 hash (`hashKey`) and shown
 * once. Creating a new one replaces the hash, so the old token stops working immediately.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { getOwnedProject, hashKey } from "./projects";

/**
 * The only accepted header form: exactly `Bearer rt_` + 32 lowercase hex, nothing around it.
 * Strict on purpose: a token in a URL or a sloppy header is a sign of a leak or a mistake,
 * and a precise rule is easy to state in the viva and to test.
 */
const BEARER_READ_TOKEN = /^Bearer (rt_[0-9a-f]{32})$/;

/**
 * Creates (or replaces) the read token for a project the user owns, and returns it once.
 * Returns null when the user doesn't own the project, the same answer as for a missing one.
 */
export async function createReadToken(userId: string, projectId: string): Promise<string | null> {
  const project = await getOwnedProject(userId, projectId);
  if (!project) return null;
  const token = `rt_${randomBytes(16).toString("hex")}`;
  await prisma.project.update({
    where: { id: project.id },
    data: { readTokenHash: hashKey(token) },
  });
  return token;
}

/**
 * Turns agent access off for a project the user owns: the stored hash is cleared, so the current
 * token stops working immediately and no token works until a new one is created. Returns false
 * when the user doesn't own the project (nothing changes).
 */
export async function revokeReadToken(userId: string, projectId: string): Promise<boolean> {
  const project = await getOwnedProject(userId, projectId);
  if (!project) return false;
  await prisma.project.update({ where: { id: project.id }, data: { readTokenHash: null } });
  return true;
}

/**
 * Finds the project a request's `Authorization` header unlocks, or null.
 * Only `Bearer rt_…` is accepted: secret and public keys are rejected even though they are
 * real credentials, because they were never meant for reading.
 */
export async function projectForReadToken(
  authorization: string | null,
): Promise<{ id: string } | null> {
  const token = authorization?.match(BEARER_READ_TOKEN)?.[1];
  if (!token) return null;
  return prisma.project.findUnique({
    where: { readTokenHash: hashKey(token) },
    select: { id: true },
  });
}
