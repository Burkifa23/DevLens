import { auth, signOut } from "@/auth";
import { Button } from "@/components/ui/button";
import { NavLink } from "@/components/nav-link";
import { Wordmark } from "@/components/wordmark";

/**
 * The header on every signed-in page: the wordmark on the left; "Projects", "Docs", the account
 * email and Log out on the right. One component, so the brand and the way out are always in the
 * same place (before, Log out existed only on the home page).
 */
export async function AppHeader() {
  const session = await auth();

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-3">
        <Wordmark />
        {/* Tight on small phones (320px fits the wordmark and three links), roomier from sm up. On phones
            "Account" replaces the email and Log out (both are on the Account page). */}
        <nav
          aria-label="Account"
          className="flex items-center gap-0 text-sm sm:gap-3 [&_a]:max-sm:px-1.5 [&_button]:max-sm:px-2"
        >
          <NavLink
            href="/projects"
            className="rounded-md px-2 py-1 text-muted-foreground no-underline hover:text-foreground"
          >
            Projects
          </NavLink>
          <NavLink
            href="/docs"
            className="rounded-md px-2 py-1 text-muted-foreground no-underline hover:text-foreground"
          >
            Docs
          </NavLink>
          {session?.user?.email && (
            <NavLink
              href="/account"
              className="hidden max-w-48 truncate rounded-md px-2 py-1 text-muted-foreground no-underline hover:text-foreground sm:inline"
            >
              {session.user.email}
            </NavLink>
          )}
          <NavLink
            href="/account"
            className="rounded-md px-2 py-1 text-muted-foreground no-underline hover:text-foreground sm:hidden"
          >
            Account
          </NavLink>
          <form action={logOut} className="hidden sm:block">
            <Button type="submit" variant="ghost" size="sm">
              Log out
            </Button>
          </form>
        </nav>
      </div>
    </header>
  );
}
