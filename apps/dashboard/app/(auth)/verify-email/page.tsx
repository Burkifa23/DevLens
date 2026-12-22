import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { ResendVerification } from "@/components/resend-verification";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { peekToken } from "@/lib/email-tokens";
import { confirmEmailAction } from "../actions";

export const metadata: Metadata = { title: "Confirm email" };

/**
 * /verify-email?token=…: opening it only checks the link, and the button confirms it, so mail
 * scanners can't. It confirms the link's own account, not whoever is logged in.
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; confirmed?: string }>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const confirmed = params.confirmed === "1";
  const valid = !confirmed && token ? await peekToken(token, "verify_email") : null;
  const loggedIn = Boolean((await auth())?.user?.id);
  const title = confirmed ? "Email confirmed" : valid ? "Confirm your email" : "Link not valid";
  const description = confirmed
    ? "Thanks: your address is confirmed."
    : valid
      ? "Confirm that this address is yours."
      : "This link has expired or was already used. Confirm links work for 24 hours.";
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">{title}</h1>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {confirmed ? (
          <Link href="/projects" className={buttonVariants()}>
            Your projects
          </Link>
        ) : valid && token ? (
          <form action={confirmEmailAction.bind(null, token)}>
            <Button type="submit" className="w-full">
              Confirm my email
            </Button>
          </form>
        ) : loggedIn ? (
          <ResendVerification />
        ) : (
          <Link href="/login" className={buttonVariants({ variant: "outline" })}>
            Log in to get a new link
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
