import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { logIn } from "../actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthForm } from "../auth-form";
import { GitHubButton, LOGIN_ERRORS } from "../github-button";

export const metadata: Metadata = { title: "Log in" };

/**
 * /login: email + password, or GitHub when configured. Success redirects to /projects. A failed
 * GitHub round trip comes back here with `?error=`, shown in words; a finished password reset
 * comes back with `?reset=1`. "Forgot password?" leads to /forgot-password.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const { error, reset } = await searchParams;
  const message = error ? (LOGIN_ERRORS[error] ?? "Login didn't complete. Try again.") : null;
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">Log in</h1>
        <CardDescription>Open your projects and traces.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {reset === "1" && (
          <Alert role="status">
            <AlertDescription>Password changed. Log in with your new password.</AlertDescription>
          </Alert>
        )}
        {message && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <GitHubButton />
        <AuthForm action={logIn} submitLabel="Log in" />
        <Link
          href="/forgot-password"
          className="justify-self-start text-sm underline underline-offset-4 max-sm:py-2"
        >
          Forgot password?
        </Link>
      </CardContent>
      <CardFooter className="text-sm text-muted-foreground">
        No account?&nbsp;
        <Link
          href="/signup"
          className="font-medium text-foreground underline underline-offset-4 hover:decoration-2"
        >
          Sign up
        </Link>
      </CardFooter>
    </Card>
  );
}
