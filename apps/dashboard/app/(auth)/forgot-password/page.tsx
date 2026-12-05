import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

/** /forgot-password: asks for an email and sends a one-hour reset link (lib/account-email.ts). */
export default function ForgotPasswordPage() {
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">Forgot password</h1>
        <CardDescription>We&apos;ll email you a link to set a new one.</CardDescription>
      </CardHeader>
      <CardContent>
        <ForgotForm />
      </CardContent>
      <CardFooter className="text-sm text-muted-foreground">
        Remembered it?&nbsp;
        <Link
          href="/login"
          className="font-medium text-foreground underline underline-offset-4 hover:decoration-2"
        >
          Log in
        </Link>
      </CardFooter>
    </Card>
  );
}
