"use server";

import { revalidatePath } from "next/cache";
import {
  createProject,
  ProjectInputError,
  rotateSecretKey,
  updateProjectSettings,
} from "@/lib/projects";
import { createReadToken, revokeReadToken } from "@/lib/read-token";
import { requireUserId } from "@/lib/session";

/**
 * What the create-project form shows: an error, or the new keys (the secret one only this once).
 */
export type CreateProjectState = {
  error?: string;
  /**
   * What the user typed, sent back with an error so React's post-submit form reset doesn't erase
   * it.
   */
  values?: { name: string; origins: string; repoUrl: string };
  created?: { id: string; name: string; publicKey: string; secretKey: string };
};

/**
 * Create-project form action. Re-checks the session itself (the proxy is only
 * an early redirect), then creates the project for the signed-in user.
 *
 * The secret key travels back to the browser in this one response and is never
 * stored or retrievable again; only its hash is in the database.
 */
export async function createProjectAction(
  _prev: CreateProjectState,
  formData: FormData,
): Promise<CreateProjectState> {
  const userId = await requireUserId();
  const values = {
    name: String(formData.get("name") ?? ""),
    origins: String(formData.get("origins") ?? ""),
    repoUrl: String(formData.get("repoUrl") ?? ""),
  };
  try {
    const { project, secretKey } = await createProject(
      userId,
      values.name,
      values.origins.split(/\r?\n/), // one origin per line
      values.repoUrl,
    );
    revalidatePath("/projects");
    return {
      created: { id: project.id, name: project.name, publicKey: project.publicKey, secretKey },
    };
  } catch (e) {
    if (e instanceof ProjectInputError) return { error: e.message, values };
    throw e;
  }
}

/**
 * "Create read token" / "Replace read token" on the settings page (Task 12). Re-checks the
 * session, then creates a new read token for a project the user owns. Like the secret key, the
 * token travels back to the browser in this one response only; the database keeps its hash.
 */
export async function createReadTokenAction(
  projectId: string,
): Promise<{ token?: string; error?: string }> {
  const userId = await requireUserId();
  const token = await createReadToken(userId, projectId);
  if (!token) return { error: "Project not found." };
  revalidatePath(`/projects/${projectId}/settings`);
  return { token };
}

/**
 * "Turn off agent access" on the settings page: re-checks the session, then clears the read
 * token of a project the user owns, so the current token stops working at once.
 */
export async function revokeReadTokenAction(projectId: string): Promise<{ error?: string }> {
  const userId = await requireUserId();
  if (!(await revokeReadToken(userId, projectId))) return { error: "Project not found." };
  revalidatePath(`/projects/${projectId}/settings`);
  return {};
}

/** What the settings form shows after Save: an error with what was typed, or "saved". */
export type SettingsState = {
  error?: string;
  saved?: boolean;
  values?: { origins: string; repoUrl: string };
};

/**
 * Save on the settings page: allowed origins (one per line) and the GitHub repository. Re-checks
 * the session, and changes only a project the user owns (`updateProjectSettings`).
 */
export async function updateSettingsAction(
  projectId: string,
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const userId = await requireUserId();
  const values = {
    origins: String(formData.get("origins") ?? ""),
    repoUrl: String(formData.get("repoUrl") ?? ""),
  };
  try {
    const project = await updateProjectSettings(userId, projectId, {
      allowedOrigins: values.origins.split(/\r?\n/),
      repoUrl: values.repoUrl,
    });
    if (!project) return { error: "Project not found.", values };
    revalidatePath(`/projects/${projectId}/settings`);
    return {
      saved: true,
      values: { origins: project.allowedOrigins.join("\n"), repoUrl: project.repoUrl ?? "" },
    };
  } catch (e) {
    if (e instanceof ProjectInputError) return { error: e.message, values };
    throw e;
  }
}

/**
 * "Replace secret key": a new key for a lost or leaked one. It travels back to the browser in
 * this one response; the old key stops working immediately (lib/projects.ts `rotateSecretKey`).
 */
export async function rotateSecretKeyAction(
  projectId: string,
): Promise<{ secretKey?: string; error?: string }> {
  const userId = await requireUserId();
  const secretKey = await rotateSecretKey(userId, projectId);
  return secretKey ? { secretKey } : { error: "Project not found." };
}
