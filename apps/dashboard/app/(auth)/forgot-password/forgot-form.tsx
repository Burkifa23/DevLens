"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FORGOT_PASSWORD_ANSWER } from "@/lib/account-email-copy";
import { forgotPasswordAction } from "../actions";

/** The Forgot password form: one email field, then the same answer whatever the address. */
export function ForgotForm() {
  // The permalink lets a submit made before the page's JavaScript loads still show the answer.
  const [state, action, pending] = useActionState(forgotPasswordAction, {}, "/forgot-password");
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Please wait…" : "Send reset link"}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {state.sent ? FORGOT_PASSWORD_ANSWER : ""}
      </p>
    </form>
  );
}
