import { expect, test } from "vitest";
import {
  BROWSER_INIT_SNIPPET,
  envSnippet,
  INSTALL_SNIPPET,
  NODE_INIT_SNIPPET,
} from "@/components/setup-snippets";

test("env snippet names the public key and never a real secret", () => {
  const s = envSnippet("pk_abc");
  expect(s).toContain('NEXT_PUBLIC_DEVLENS_KEY="pk_abc"');
  expect(s).not.toMatch(/sk_[A-Za-z0-9]{8,}/);
});

test("init snippets use the env names the env snippet defines", () => {
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "NEXT_PUBLIC_DEVLENS_KEY"])
    expect(BROWSER_INIT_SNIPPET).toContain(name);
  for (const name of ["NEXT_PUBLIC_DEVLENS_ENDPOINT", "DEVLENS_SECRET_KEY"])
    expect(NODE_INIT_SNIPPET).toContain(name);
});

test("install is a plain npm install of the published SDKs", () => {
  expect(INSTALL_SNIPPET).toBe("npm install @devlenshq/sdk-browser @devlenshq/sdk-node");
});

test("the server snippet only configures the SDK when both keys are set, like the demo app", () => {
  expect(NODE_INIT_SNIPPET).toMatch(/if \(endpoint && secretKey\)/);
  expect(NODE_INIT_SNIPPET).not.toContain("!,");
});

test("env snippet fills in this dashboard's ingest URL when it is known", () => {
  expect(envSnippet("pk_abc", "https://devlens.example")).toContain(
    'NEXT_PUBLIC_DEVLENS_ENDPOINT="https://devlens.example/api/ingest"',
  );
  expect(envSnippet("pk_abc")).toContain(
    'NEXT_PUBLIC_DEVLENS_ENDPOINT="<dashboard URL>/api/ingest"',
  );
});
