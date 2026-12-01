"use client";
import { useEffect } from "react";
import { init } from "@devlenshq/sdk-browser";

/**
 * Starts the browser SDK once the page loads. It uses the project's **public** key,
 * which can only submit `browser` spans from an allowed Origin, so it is safe to ship.
 * Renders nothing. Calling `init` twice (React strict mode) is safe: the SDK never adds
 * its listeners twice.
 */
export function DevLensInit() {
  useEffect(() => {
    const endpoint = process.env.NEXT_PUBLIC_DEVLENS_ENDPOINT;
    const publicKey = process.env.NEXT_PUBLIC_DEVLENS_KEY;
    // Without keys the app still works; it just records no browser spans.
    if (endpoint && publicKey) init({ endpoint, publicKey });
  }, []);
  return null;
}
