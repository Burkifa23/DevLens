import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { peekToken } from "@/lib/email-tokens";
import { resetPasswordAction } from "../actions";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Reset password" };

/**
 * /reset-password?token=…: the link from the reset email. Opening the page only checks the link
 * (`peekToken`); submitting the form is what uses it, so mail scanners that open links can't
 * burn it. The expiry is checked again on submit.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const raw = (await searchParams).token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  const valid = token ? await peekToken(token, "reset_password") : null;
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">Set a new password</h1>
        {!valid && <CardDescription>This link has expired or was already used.</CardDescription>}
      </CardHeader>
      <CardContent>
        {valid && token ? (
          <ResetForm action={resetPasswordAction.bind(null, token)} />
        ) : (
          <p className="text-sm">
            Reset links work once, for one hour.{" "}
            <Link href="/forgot-password" className="font-medium underline underline-offset-4">
              Send a new link
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
