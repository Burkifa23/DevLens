import { prisma } from "@/lib/db";
import { ResendVerification } from "@/components/resend-verification";

/**
 * "Confirm your email" for a logged-in user who hasn't proved their address yet. Nothing is
 * blocked (soft verification): it asks, and offers a new link. Renders nothing once confirmed.
 */
export async function VerifyEmailBanner({ userId }: { userId: string }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (!user || user.emailVerifiedAt) return null;
  return (
    <section
      aria-label="Confirm your email"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm"
    >
      <p className="min-w-0 [overflow-wrap:anywhere]">
        <strong className="font-semibold">Confirm your email:</strong> we sent a link to{" "}
        {user.email}.
      </p>
      <ResendVerification />
    </section>
  );
}
