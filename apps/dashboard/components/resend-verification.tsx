"use client";

import { useActionState } from "react";
import { resendVerificationAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/** "Resend" for the confirm-email link, with the result announced in a status line. */
export function ResendVerification() {
  const [state, action, pending] = useActionState(resendVerificationAction, { note: "" });
  return (
    <form action={action} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button type="submit" variant="outline" size="sm" disabled={pending} className="max-sm:h-11">
        {pending ? "Sending…" : "Resend"}
      </Button>
      <span role="status" className="text-sm text-muted-foreground">
        {state.note}
      </span>
    </form>
  );
}
