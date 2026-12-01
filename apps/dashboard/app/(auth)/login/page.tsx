import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { logIn } from "../actions";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Log in" };

/** /login — email + password sign-in. Success redirects to /projects. */
export default function LoginPage() {
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">Log in</h1>
        <CardDescription>Open your projects and traces.</CardDescription>
      </CardHeader>
      <CardContent>
        <AuthForm action={logIn} submitLabel="Log in" />
      </CardContent>
      <CardFooter className="text-sm text-muted-foreground">
        No account?&nbsp;
        <Link href="/signup" className="font-medium text-foreground underline underline-offset-4 hover:decoration-2">
          Sign up
        </Link>
      </CardFooter>
    </Card>
  );
}
