import type { Metadata } from "next";
import { auth, githubLoginEnabled, signOut } from "@/auth";
import { AppHeader } from "@/components/app-header";
import { SettingsSection } from "@/components/settings-section";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { revokeSessions } from "@/lib/session-version";
import { requireUserId } from "@/lib/session";
import { VerifyEmailBanner } from "@/components/verify-email-banner";

export const metadata: Metadata = { title: "Account" };

/**
 * /account: who you are logged in as, how you can log in, and "Log out everywhere", which ends
 * every session on every device (lib/session-version.ts), for a lost laptop or a shared computer.
 */
export default async function AccountPage() {
  const userId = await requireUserId();
  const session = await auth();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true, createdAt: true },
  });

  async function logOut() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  async function logOutEverywhere() {
    "use server";
    await revokeSessions(await requireUserId());
    await signOut({ redirectTo: "/login" });
  }

  return (
    <>
      <AppHeader />
      <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 px-4 py-10">
        <VerifyEmailBanner userId={userId} />
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <div>
          <SettingsSection title="Logged in as" description="Your DevLens account.">
            <p className="font-medium">{session?.user?.email}</p>
            <p className="text-muted-foreground">
              {user.passwordHash
                ? "You log in with your email and password."
                : "You log in with GitHub."}
              {githubLoginEnabled &&
                user.passwordHash &&
                " You can also use Continue with GitHub, if your GitHub account has this email."}
            </p>
          </SettingsSection>
          <SettingsSection title="Log out" description="Ends the session in this browser.">
            <form action={logOut}>
              <Button type="submit" variant="outline">
                Log out
              </Button>
            </form>
          </SettingsSection>
          <SettingsSection
            title="Log out everywhere"
            description="Ends every session of this account, on every device and browser, including this one. Sessions otherwise last 7 days."
          >
            <form action={logOutEverywhere}>
              <Button type="submit" variant="outline">
                Log out everywhere
              </Button>
            </form>
          </SettingsSection>
        </div>
      </main>
    </>
  );
}
