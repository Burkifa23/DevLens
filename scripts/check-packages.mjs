#!/usr/bin/env node
/**
 * Proves the SDKs can be installed and used outside this repository, the way a real user would
 * get them from npm. Run with `pnpm check:packages` (it builds first).
 *
 * 1. `pnpm pack` each publishable package into a temporary folder. Packing applies the same
 *    rewrites as publishing: `publishConfig` (exports → dist) and `workspace:*` → a real version.
 * 2. Creates an empty project in another temporary folder, outside the repo, and installs the
 *    three tarballs with plain npm, so nothing can resolve back into the workspace.
 * 3. Imports each package with plain Node (real ESM resolution, no bundler) and checks the
 *    public functions are there, then checks every tarball ships `.d.ts` types and no tests.
 * 4. Starts the MCP server the way an agent does (its `devlens-mcp` command, as `npx -y
 *    @devlenshq/mcp` would), completes the MCP handshake over stdin/stdout and lists its tools.
 *
 * Exits non-zero with a message on the first failure.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const PACKAGES = ["shared", "sdk-browser", "sdk-node", "mcp"];
/** The MCP tools an agent must see after the handshake. */
const MCP_TOOLS = ["list_failed_traces", "get_trace_context", "open_trace_in_browser"];
/** What a user must be able to import from each package. */
const EXPECTED_EXPORTS = {
  "@devlenshq/shared": ["SpanSchema", "sanitizeSpan", "parseTraceparent"],
  "@devlenshq/sdk-browser": ["init", "track"],
  "@devlenshq/sdk-node": ["configure", "span", "withDevLens", "instrumentPrisma"],
};

const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const fail = (message) => {
  console.error(`check-packages: ${message}`);
  process.exit(1);
};

const packDir = mkdtempSync(path.join(tmpdir(), "devlens-pack-"));
const appDir = mkdtempSync(path.join(tmpdir(), "devlens-consumer-"));
try {
  // 1. Pack (pnpm is whatever launched this script, or pnpm on PATH).
  const pnpm =
    process.env.npm_execpath?.endsWith(".cjs") || process.env.npm_execpath?.endsWith(".js")
      ? [process.execPath, process.env.npm_execpath]
      : ["pnpm"];
  for (const pkg of PACKAGES) {
    run(
      pnpm[0],
      [...pnpm.slice(1), "pack", "--pack-destination", packDir],
      path.join(root, "packages", pkg),
    );
  }
  const tarballs = readdirSync(packDir).filter((f) => f.endsWith(".tgz"));
  if (tarballs.length !== PACKAGES.length)
    fail(`expected ${PACKAGES.length} tarballs, got ${tarballs.join(", ")}`);

  // 3b. Contents: types shipped, no tests or fixtures, no TypeScript sources.
  for (const t of tarballs) {
    const files = run("tar", ["-tzf", path.join(packDir, t)])
      .split("\n")
      .filter(Boolean);
    // Libraries ship types; the MCP server is a command, so it ships its entry point instead.
    const entry = t.startsWith("devlenshq-mcp-") ? "dist/index.js" : "dist/index.d.ts";
    if (!files.some((f) => f.endsWith(entry))) fail(`${t} has no ${entry}`);
    const stray = files.filter((f) => /\.test\.|test-fixtures|\/src\//.test(f));
    if (stray.length > 0) fail(`${t} ships files it shouldn't: ${stray.join(", ")}`);
  }

  // 2. A fresh project outside the repo, installing only the tarballs (and their npm deps).
  writeFileSync(
    path.join(appDir, "package.json"),
    JSON.stringify({ name: "consumer", private: true, type: "module" }),
  );
  run(
    "npm",
    ["install", "--no-audit", "--no-fund", ...tarballs.map((t) => path.join(packDir, t))],
    appDir,
  );

  // 3a. Plain Node imports: no bundler to paper over missing extensions or src paths.
  for (const [name, exports] of Object.entries(EXPECTED_EXPORTS)) {
    const script = `const m = await import(${JSON.stringify(name)}); const missing = ${JSON.stringify(exports)}.filter((e) => typeof m[e] !== "function" && typeof m[e] !== "object"); if (missing.length) { console.error("missing: " + missing.join(", ")); process.exit(1); }`;
    try {
      run(process.execPath, ["--input-type=module", "-e", script], appDir);
    } catch (err) {
      fail(`importing ${name} from a fresh project failed:\n${err.stderr || err.message}`);
    }
  }
  // 4. The MCP server: initialize, then tools/list, as newline-delimited JSON-RPC on stdin.
  const bin = path.join(appDir, "node_modules", ".bin", "devlens-mcp");
  const messages = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "check-packages", version: "1" },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
  ];
  const mcp = spawnSync(bin, [], {
    input: messages.map((m) => JSON.stringify(m)).join("\n") + "\n",
    env: {
      ...process.env,
      DEVLENS_URL: "http://localhost:1",
      DEVLENS_READ_TOKEN: `rt_${"0".repeat(32)}`,
    },
    encoding: "utf8",
    timeout: 15_000,
  });
  const replies = (mcp.stdout ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const tools = replies.find((r) => r.id === 2)?.result?.tools?.map((t) => t.name) ?? [];
  const missingTools = MCP_TOOLS.filter((t) => !tools.includes(t));
  if (missingTools.length)
    fail(`the MCP server did not list ${missingTools.join(", ")}:\n${mcp.stderr || mcp.stdout}`);
  // Without its settings it must refuse to start and say why, on stderr.
  const bare = spawnSync(bin, [], {
    env: { PATH: process.env.PATH },
    encoding: "utf8",
    timeout: 15_000,
  });
  if (bare.status !== 1 || !bare.stderr.includes("DEVLENS_URL"))
    fail("the MCP server should exit 1 and explain when DEVLENS_URL is missing");

  console.log(
    `check-packages: OK (${tarballs.join(", ")} install outside the repo; libraries import, the MCP server answers ${tools.length} tools)`,
  );
} catch (err) {
  fail(err.stderr || err.message);
} finally {
  rmSync(packDir, { recursive: true, force: true });
  rmSync(appDir, { recursive: true, force: true });
}
