import { defineConfig } from "vitest/config";

// Unit tests only: anything touching the database is mocked (the demo app has no test database).
export default defineConfig({
  resolve: { alias: { "@": __dirname } },
  test: { environment: "node" },
});
