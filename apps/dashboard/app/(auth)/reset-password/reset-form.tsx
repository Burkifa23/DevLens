"use client";

import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * The new-password form on /reset-password. `action` is the reset action bound to the link's token.
 */
export function ResetForm({
  action,
}: {
  action: (
    prev: { error?: string; expired?: boolean },
    formData: FormData,
  ) => Promise<{ error?: string; expired?: boolean }>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="password">New password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          maxLength={72}
          required
          aria-describedby="password-hint"
        />
        <p id="password-hint" className="text-sm text-muted-foreground">
          At least 10 characters. Setting it logs out every session of your account.
        </p>
      </div>
      {state.error && (
        <Alert variant="destructive" aria-live="polite">
          <CircleAlert aria-hidden />
          <AlertDescription>
            {state.error}{" "}
            {state.expired && (
              <Link href="/forgot-password" className="underline underline-offset-4">
                Send a new link
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Please wait…" : "Set new password"}
      </Button>
    </form>
  );
}
