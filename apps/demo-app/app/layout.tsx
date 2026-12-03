import type { Metadata } from "next";
import { DevLensInit } from "./devlens-init";
import "./globals.css";

export const metadata: Metadata = {
  title: "DevLens demo app",
  description: "A small registration app with intentional bugs, instrumented with DevLens.",
  // It fails on purpose, so keep it out of search results; people reach it from devlenshq.dev.
  robots: { index: false, follow: false },
};

/** Root layout: starts the DevLens browser SDK on every page. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-neutral-900 antialiased">
        <DevLensInit />
        {children}
      </body>
    </html>
  );
}
