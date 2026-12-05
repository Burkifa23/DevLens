import { expect, test } from "vitest";
import { demoSeedSettings } from "@/prisma/seed-settings";

test("local defaults: demo on localhost:3001, team repo for source links", () => {
  expect(demoSeedSettings({})).toEqual({
    origins: ["http://localhost:3001"],
    repoUrl: "https://github.com/Burkifa23/DevLens",
  });
});

test("deployed: origin and repo come from the environment", () => {
  expect(
    demoSeedSettings({
      DEMO_ORIGIN: "https://devlens-demo.onrender.com",
      DEMO_REPO_URL: "https://github.com/team/Fork",
    }),
  ).toEqual({
    origins: ["https://devlens-demo.onrender.com"],
    repoUrl: "https://github.com/team/Fork",
  });
});

test("several origins can be allowed, comma-separated", () => {
  expect(
    demoSeedSettings({ DEMO_ORIGIN: "https://a.example, http://localhost:3001" }).origins,
  ).toEqual(["https://a.example", "http://localhost:3001"]);
});

test("a DEMO_ORIGIN that is set but empty stops the seed instead of allowing no origins", () => {
  // Zero allowed origins would make the dashboard reject every browser span from the demo.
  for (const empty of ["", "  ", " , "])
    expect(() => demoSeedSettings({ DEMO_ORIGIN: empty })).toThrow(/DEMO_ORIGIN is empty/);
});
