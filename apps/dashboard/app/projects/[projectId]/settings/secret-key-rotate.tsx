"use client";

import { useState, useTransition } from "react";
import { KeyField } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { rotateSecretKeyAction } from "../../actions";

/**
 * "Replace secret key" for a lost or leaked key. Two steps, without a browser dialog: the first
 * click says what will happen (the old key stops working at once, so every server using it must
 * be updated), the second does it. The new key is then shown once, to copy.
 */
export function SecretKeyRotate({ projectId }: { projectId: string }) {
  const [step, setStep] = useState<"idle" | "confirm">("idle");
  const [secretKey, setSecretKey] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  if (secretKey) {
    return (
      <div className="grid gap-2" role="status">
        <span className="font-medium">
          New secret key (copy it now, it won&apos;t be shown again)
        </span>
        <KeyField value={secretKey} label="Copy new secret key" />
        <p className="text-muted-foreground">
          Put it in your server&apos;s environment as DEVLENS_SECRET_KEY and restart it.
        </p>
      </div>
    );
  }
  if (step === "confirm") {
    return (
      <div
        className="grid gap-3 rounded-lg border p-4"
        role="group"
        aria-labelledby="rotate-confirm"
      >
        <p id="rotate-confirm">
          The current secret key will stop working immediately. Servers using it will lose their
          traces until you update them.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await rotateSecretKeyAction(projectId);
                setSecretKey(result.secretKey);
                setError(result.error);
              })
            }
          >
            {pending ? "Replacing…" : "Replace the secret key"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setStep("idle")}>
            Cancel
          </Button>
        </div>
        {error && <p className="text-status-error">{error}</p>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-muted-foreground">Hidden: only its hash is stored.</p>
      <Button type="button" variant="outline" size="sm" onClick={() => setStep("confirm")}>
        Replace secret key
      </Button>
    </div>
  );
}
