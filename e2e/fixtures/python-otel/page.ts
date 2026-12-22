/**
 * Page script for e2e/otlp.spec.ts. `register(email)` runs one tracked registration against the
 * Python backend.
 */
import { init, track } from "../../../packages/sdk-browser/src/index.ts";

const config = (window as unknown as { __DEVLENS__: { endpoint: string; publicKey: string } })
  .__DEVLENS__;
init({ endpoint: config.endpoint, publicKey: config.publicKey });

Object.assign(window, {
  register: async (email: string) =>
    (
      await track("Register twice", (f) =>
        f("/api/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        }),
      )
    ).status,
});
