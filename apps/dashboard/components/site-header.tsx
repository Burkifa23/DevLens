import { auth, signOut } from "@/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { NavLink } from "@/components/nav-link";
import { Wordmark } from "@/components/wordmark";

/**
 * The header on public pages (the landing page, /demo and /docs): the wordmark on the left; on the
 * right "Docs", then "Log in" and "Sign up" for visitors, or "Projects" and "Log out" once signed
 * in. Signed-in pages use `AppHeader` instead; both put the brand in the same place, and both mark
 * the section you are in (`NavLink`).
 */
export async function SiteHeader() {
  const session = await auth();

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-4">
      <Wordmark />
      {/* Tight on small phones (320px fits the wordmark and three links), roomier from sm up. */}
      <nav
        aria-label="Account"
        className="flex items-center gap-0.5 text-sm sm:gap-2 [&_a]:max-sm:px-2 [&_button]:max-sm:px-2 [&_a]:pointer-coarse:h-11 [&_button]:pointer-coarse:h-11"
      >
        <NavLink href="/docs" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Docs
        </NavLink>
        {session?.user ? (
          <>
            <NavLink href="/projects" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Projects
            </NavLink>
            <form action={logOut}>
              <Button type="submit" variant="ghost" size="sm">
                Log out
              </Button>
            </form>
          </>
        ) : (
          <>
            <NavLink href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Log in
            </NavLink>
            <NavLink href="/signup" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Sign up
            </NavLink>
          </>
        )}
      </nav>
    </header>
  );
}
