import type { Metadata } from "next";
import { Geist, Geist_Mono, Schibsted_Grotesk } from "next/font/google";
import { appUrl } from "@/lib/email";
import "./globals.css";

// Variable names match the theme in globals.css (--font-sans, --font-geist-mono).
const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Headings and the wordmark: a compact grotesk with more character than Geist, so the
// minimal UI still has a recognisable voice (globals.css maps it to --font-heading).
const display = Schibsted_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700"],
});

const DESCRIPTION =
  "Trace a failure from the browser click to the database query, and hand the evidence to your AI agent.";

// Makes canonical and preview-image URLs absolute. Canonicals are set per page, never here: every
// page below would inherit a layout's.
export const metadata: Metadata = {
  metadataBase: new URL(appUrl("/")),
  title: { default: "DevLens", template: "%s · DevLens" },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "DevLens", locale: "en_GB" },
  twitter: { card: "summary_large_image" },
};

/** Root layout shared by every dashboard page. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
