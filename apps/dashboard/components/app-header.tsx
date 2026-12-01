import Link from "next/link";
import { auth, signOut } from "@/auth";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

/**
 * The header on every signed-in page: the wordmark on the left; "Projects", the account email
 * and Log out on the right. One component, so the brand and the way out are always in the same
 * place (before, Log out existed only on the home page).
 */
export async function AppHeader() {
  const session = await auth();

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <Wordmark />
        <nav aria-label="Account" className="flex items-center gap-1 text-sm sm:gap-3">
          <Link href="/projects" className="rounded-md px-2 py-1 text-muted-foreground no-underline hover:text-foreground">
            Projects
          </Link>
          {session?.user?.email && (
            <span className="hidden max-w-48 truncate text-muted-foreground sm:inline">{session.user.email}</span>
          )}
          <form action={logOut}>
            <Button type="submit" variant="ghost" size="sm">
              Log out
            </Button>
          </form>
        </nav>
      </div>
    </header>
  );
}
