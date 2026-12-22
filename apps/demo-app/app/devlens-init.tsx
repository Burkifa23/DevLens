"use client";
import { useEffect } from "react";
import { init } from "@devlenshq/sdk-browser";

/**
 * Starts the browser SDK. The public key is safe to ship: it can only send `browser` spans from an
 * allowed origin.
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
