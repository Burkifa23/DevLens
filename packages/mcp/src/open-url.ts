/**
 * Opens a URL in the user's default browser, for the `open_trace_in_browser` tool (agent links).
 *
 * Uses the platform's own opener, run with execFile (no shell, so nothing in the URL is ever
 * interpreted as a command). Its output is captured, never inherited: stdout is the MCP channel.
 */
import { execFile } from "node:child_process";

/** The opener command and arguments for this platform. */
function opener(url: string): [string, string[]] {
  if (process.platform === "darwin") return ["open", [url]];
  // rundll32 avoids `cmd /c start`, whose parser treats & and ^ in a URL as syntax.
  if (process.platform === "win32") return ["rundll32", ["url.dll,FileProtocolHandler", url]];
  return ["xdg-open", [url]];
}

/**
 * Resolves once the opener has started the browser; rejects if it can't (no GUI, missing command).
 */
export function openUrl(url: string): Promise<void> {
  const [command, args] = opener(url);
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 10_000 }, (err) => (err ? reject(err) : resolve()));
  });
}
