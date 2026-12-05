import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { createProject, hashKey } from "@/lib/projects";
import { createReadToken, projectForReadToken, revokeReadToken } from "@/lib/read-token";

let userA: string;
let userB: string;
let projectId: string;

beforeEach(async () => {
  userA = (await prisma.user.create({ data: { email: "a@b.co", passwordHash: "x" } })).id;
  userB = (await prisma.user.create({ data: { email: "c@d.co", passwordHash: "x" } })).id;
  projectId = (await createProject(userA, "Demo", [])).project.id;
});

test("token is returned once, rt_ + 32 hex, stored hashed", async () => {
  const token = await createReadToken(userA, projectId);
  expect(token).toMatch(/^rt_[0-9a-f]{32}$/);
  const row = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  expect(row.readTokenHash).toBe(hashKey(token!));
  expect(JSON.stringify(row)).not.toContain(token);
  expect(await projectForReadToken(`Bearer ${token}`)).toEqual({ id: projectId });
});

test("only the owner can create a token", async () => {
  expect(await createReadToken(userB, projectId)).toBeNull();
  expect(
    (await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).readTokenHash,
  ).toBeNull();
});

test("rotation invalidates the old token", async () => {
  const old = await createReadToken(userA, projectId);
  const replacement = await createReadToken(userA, projectId);
  expect(replacement).not.toBe(old);
  expect(await projectForReadToken(`Bearer ${old}`)).toBeNull();
  expect(await projectForReadToken(`Bearer ${replacement}`)).toEqual({ id: projectId });
});

test("rejects malformed and non-read credentials", async () => {
  const token = (await createReadToken(userA, projectId))!;
  const { secretKey, project } = await createProject(userA, "Other", []);
  for (const header of [
    null,
    "",
    token,
    `bearer ${token}`,
    `Bearer  ${token}`,
    `Bearer ${token} `,
    `Basic ${token}`,
    `Bearer ${secretKey}`,
    `Bearer ${project.publicKey}`,
    "Bearer rt_short",
    `Bearer ${token.toUpperCase()}`,
  ]) {
    expect(await projectForReadToken(header)).toBeNull();
  }
});

test("revoking turns agent access off: the token stops working, only for the owner", async () => {
  const token = await createReadToken(userA, projectId);
  expect(await revokeReadToken(userB, projectId)).toBe(false); // not the owner: nothing changes
  expect(await projectForReadToken(`Bearer ${token}`)).toEqual({ id: projectId });
  expect(await revokeReadToken(userA, projectId)).toBe(true);
  expect(await projectForReadToken(`Bearer ${token}`)).toBeNull();
  expect(
    (await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).readTokenHash,
  ).toBeNull();
});
