/**
 * Read tokens (`rt_…`): let an agent's MCP server read one project's traces, and nothing else.
 * Stored only as a SHA-256 hash; creating a new one stops the old one at once.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "./db";
import { getOwnedProject, hashKey } from "./projects";

/** The only accepted header: exactly `Bearer rt_` and 32 hex characters. */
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
 * Turns agent access off: the current token stops working at once. False when the user doesn't own
 * the project.
 */
export async function revokeReadToken(userId: string, projectId: string): Promise<boolean> {
  const project = await getOwnedProject(userId, projectId);
  if (!project) return false;
  await prisma.project.update({ where: { id: project.id }, data: { readTokenHash: null } });
  return true;
}

/**
 * The project a read token unlocks, or null. Secret and public keys are refused: they aren't for
 * reading.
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
