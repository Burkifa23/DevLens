import type { Metadata } from "next";
import { Wordmark } from "@/components/wordmark";

// Log in, sign up and the email-link pages: reachable, but nothing to show in search results.
export const metadata: Metadata = { robots: { index: false, follow: true } };

/** Centered single-card layout for /login and /signup. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12">
      <Wordmark className="text-xl" />
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
