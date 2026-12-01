import Link from "next/link";
import { auth, signOut } from "@/auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

/**
 * The header on public pages (the landing page and /demo): the wordmark on the left; on the
 * right "Log in" and "Sign up" for visitors, or "Your projects" and "Log out" once signed in.
 * Signed-in pages use `AppHeader` instead; both put the brand in the same place.
 */
export async function SiteHeader() {
  const session = await auth();

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4">
      <Wordmark />
      <nav aria-label="Account" className="flex items-center gap-2 text-sm">
        {session?.user ? (
          <>
            <Link href="/projects" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Your projects
            </Link>
            <form action={logOut}>
              <Button type="submit" variant="ghost" size="sm">
                Log out
              </Button>
            </form>
          </>
        ) : (
          <>
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Log in
            </Link>
            <Link href="/signup" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Sign up
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
