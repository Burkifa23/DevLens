import { redirect } from "next/navigation";
import { auth } from "@/auth";

/**
 * The signed-in user's id, or a redirect to /login. Call it at the top of every protected page and
 * action: `proxy.ts` must not be relied on alone.
 */
export async function requireUserId(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/login");
  return id;
}
