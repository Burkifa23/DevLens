import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { ResendVerification } from "@/components/resend-verification";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { confirmEmail } from "@/lib/account-email";

export const metadata: Metadata = { title: "Confirm email" };

/**
 * /verify-email?token=…: the link from the confirm email. It confirms the link's own account
 * (not whoever is logged in) and needs no login. A dead link offers a new one when logged in.
 */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  const confirmed = token ? await confirmEmail(token) : false;
  const loggedIn = Boolean((await auth())?.user?.id);
  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">{confirmed ? "Email confirmed" : "Link not valid"}</h1>
        <CardDescription>
          {confirmed ? "Thanks: your address is confirmed." : "This link has expired or was already used. Confirm links work for 24 hours."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {confirmed ? (
          <Link href="/projects" className={buttonVariants()}>
            Your projects
          </Link>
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
