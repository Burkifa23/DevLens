import { expect, test } from "vitest";
import { BROWSER_INIT_SNIPPET, envSnippet, INSTALL_SNIPPET, NODE_INIT_SNIPPET } from "@/components/setup-snippets";

test("env snippet names the public key and never a real secret", () => {
  const s = envSnippet("pk_abc");
  expect(s).toContain('NEXT_PUBLIC_DEVLENS_KEY="pk_abc"');
  expect(s).not.toMatch(/sk_[A-Za-z0-9]{8,}/);
});

test("init snippets use the env names the env snippet defines", () => {
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "NEXT_PUBLIC_DEVLENS_KEY"]) expect(BROWSER_INIT_SNIPPET).toContain(name);
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "DEVLENS_SECRET_KEY"]) expect(NODE_INIT_SNIPPET).toContain(name);
});

test("install uses the workspace, because the SDKs are not published to npm", () => {
  expect(INSTALL_SNIPPET).toContain("@devlens/sdk-browser@workspace:*");
  expect(INSTALL_SNIPPET).toContain("@devlens/sdk-node@workspace:*");
});

test("the server snippet only configures the SDK when both keys are set, like the demo app", () => {
  expect(NODE_INIT_SNIPPET).toMatch(/if \(endpoint && secretKey\)/);
  expect(NODE_INIT_SNIPPET).not.toContain("!,");
});
