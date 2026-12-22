import { githubLoginEnabled, signIn } from "@/auth";
import { StackLogo } from "@/components/stack-logos";
import { Button } from "@/components/ui/button";

/**
 * "Continue with GitHub", shown only when the GitHub OAuth app is configured. It creates the
 * account if needed, so the same button serves login and sign-up.
 */
export function GitHubButton() {
  if (!githubLoginEnabled) return null;
  async function continueWithGitHub() {
    "use server";
    await signIn("github", { redirectTo: "/projects" });
  }
  return (
    <form action={continueWithGitHub} className="grid gap-4">
      <Button type="submit" variant="outline" className="w-full">
        <StackLogo slug="github" className="size-4" /> Continue with GitHub
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-border" /> or with email{" "}
        <span className="h-px flex-1 bg-border" />
      </div>
    </form>
  );
}

/**
 * What an error from the GitHub round trip means, in words (Auth.js sends `?error=` back to
 * /login).
 */
export const LOGIN_ERRORS: Record<string, string> = {
  AccessDenied:
    "GitHub login needs a verified primary email on your GitHub account. Verify it on GitHub, then try again.",
  OAuthCallbackError: "GitHub login was cancelled or didn't complete. Try again.",
  Configuration: "Login is misconfigured on this server. Try email and password instead.",
};
