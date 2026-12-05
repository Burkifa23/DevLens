/**
 * Test-only page script for the cross-origin e2e cases (Task 11 Step 1b), bundled with the real
 * browser SDK by e2e/fixtures/server.mts. It exposes two helpers the tests call with page.evaluate.
 */
import { init, track } from "../../packages/sdk-browser/src/index.ts";

type Config = { endpoint: string; publicKey: string; approvedApi: string };
const config = (window as unknown as { __DEVLENS__: Config }).__DEVLENS__;

// Only the approved API origin may receive traceparent; any other origin must not.
init({
  endpoint: config.endpoint,
  publicKey: config.publicKey,
  traceOrigins: [config.approvedApi],
});

Object.assign(window, {
  /**
   * Runs one tracked fetch; resolves to the HTTP status, or "network-error" if it never completed.
   */
  call: async (name: string, url: string, requestInit?: RequestInit) => {
    try {
      return (await track(name, (f) => f(url, requestInit))).status;
    } catch {
      return "network-error";
    }
  },
  /** Same, but passes a Request object with its own header, to check the SDK keeps it. */
  callWithRequest: async (name: string, url: string) =>
    (
      await track(name, (f) =>
        f(new Request(url, { method: "POST", headers: { "x-demo": "kept" } })),
      )
    ).status,
});
