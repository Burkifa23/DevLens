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

// metadataBase makes every canonical and preview-image URL absolute on APP_URL
// (https://devlenshq.dev in production). The preview image itself is app/opengraph-image.tsx.
// Canonical URLs are set per public page, never here: a layout's canonical would be inherited by
// every page below it and point them all at one address.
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
