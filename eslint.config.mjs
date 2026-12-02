// Shared lint rules for the plain TypeScript packages. The Next.js apps add their
// own eslint.config.mjs (from create-next-app), which ESLint picks up first.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // Generated, git-ignored files of the Python OpenTelemetry fixture (its virtualenv and the browser
  // bundle copied in for it): not ours to lint, and absent in CI, so local lint matches CI.
  { ignores: ["e2e/fixtures/python-otel/.venv/**", "e2e/fixtures/python-otel/static/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
