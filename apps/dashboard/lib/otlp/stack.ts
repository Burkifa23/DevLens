/**
 * Finding "where it broke" in an OpenTelemetry exception's stack trace (OpenTelemetry ingest,
 * Task 1). OTel SDKs record the stack as plain text in the `exception.stacktrace` event
 * attribute, in each language's own format, so DevLens reads it with one pattern per format.
 *
 * The rule matches the Node SDK's `sourceFromStack`: take the frame closest to the failure
 * that is in the app's own code, as a repository-relative path, or return nothing. Never guess.
 */

/**
 * One frame as read from a stack line: its file, its line number, and the function or method if
 * shown.
 */
type Frame = { file: string; line: number; method?: string };

/** The largest line number the database stores (Postgres `integer`). */
const MAX_LINE = 2_147_483_647;
/** How much of a stack trace is read, and the longest line considered. Real frames are short; this
 * bounds the regex work, so one hostile 1 MiB trace can't stall the dashboard. */
const MAX_STACK_CHARS = 64 * 1024;
const MAX_STACK_LINES = 500;
const MAX_LINE_CHARS = 1000;

/** Frame patterns, one per stack-trace format. Each returns the frame on a line, or null. */
const PATTERNS: Array<(line: string) => Frame | null> = [
  // Python:  File "/srv/app/x.py", line 42, in register_user
  (l) => match(l, /^\s*File "(.+?)", line (\d+)(?:, in (.+))?$/, 1, 2, 3),
  // .NET:  at Acme.Registration.Register() in /src/Acme/Registration.cs:line 31
  (l) => match(l, /^\s*at ([^()]+?)(?:\([^)]*\))? in (.+):line (\d+)\s*$/, 2, 3, 1),
  // Java:  at com.acme.RegistrationService.register(RegistrationService.java:57)
  (l) => match(l, /^\s*at ([\w$.<>]+)\(([\w$.-]+\.\w+):(\d+)\)\s*$/, 2, 3, 1),
  // Node:  at registerUser (/app/src/register.ts:14:11)   or   at /app/src/register.ts:14:11
  (l) => match(l, /^\s*at (?:(?:async )?(.+?) \()?(.+?):(\d+):\d+\)?\s*$/, 2, 3, 1),
  // PHP:  #1 /var/www/src/Registration.php(23): App\Db->insert()
  (l) => match(l, /^#\d+ (.+?)\((\d+)\): (.+)$/, 1, 2, 3),
  // Go:  <tab>/home/ci/app/internal/register.go:88 +0x1d
  (l) => match(l, /^\s+(\/.+?\.go):(\d+)(?: \+0x[0-9a-f]+)?\s*$/, 1, 2),
  // Ruby:  /app/app/models/user.rb:12:in `register'
  (l) => match(l, /^\s*(.+?\.rb):(\d+):in /, 1, 2),
];

/** Runs `re` on `line` and builds a Frame from the given capture groups. */
function match(
  line: string,
  re: RegExp,
  fileGroup: number,
  lineGroup: number,
  methodGroup?: number,
): Frame | null {
  const m = re.exec(line);
  if (!m) return null;
  const n = Number(m[lineGroup]);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_LINE) return null;
  return { file: m[fileGroup]!, line: n, method: methodGroup ? m[methodGroup] : undefined };
}

/**
 * Paths of installed libraries and language runtimes in every supported language: never the app's
 * code.
 */
const LIBRARY_PATH =
  /(^|[/\\])(site-packages|dist-packages|node_modules|vendor|gems|bundle|\.cargo|go\/src|go\/pkg|lib\/python[\d.]*|<frozen [^>]+>)([/\\]|$)|^node:|^internal\//;

/**
 * Java and .NET frames carry no directory, so library code is recognised by namespace instead.
 * An app class in one of these namespaces would be skipped; that is the accepted cost.
 */
const LIBRARY_NAMESPACE =
  /^(java|javax|jdk|sun|kotlin|kotlinx|scala|org\.springframework|org\.hibernate|org\.apache|org\.h2|com\.zaxxer|com\.mysql|org\.postgresql|io\.opentelemetry|System|Microsoft|Npgsql)\./;

/** A frame's file as a path: Node ES modules print `file:///srv/app/x.js` URLs, percent-encoded. */
function asPath(file: string): string {
  if (!file.startsWith("file://")) return file;
  try {
    return decodeURIComponent(new URL(file).pathname);
  } catch {
    return file;
  }
}

/**
 * Makes `file` relative to `repoRoot` with "/" separators, or returns null when that isn't
 * possible.
 */
function relative(file: string, repoRoot: string | undefined): string | null {
  const path = asPath(file).replaceAll("\\", "/");
  const absolute = path.startsWith("/") || /^[a-z]:\//i.test(path);
  if (!absolute) return path; // already relative (e.g. a Java file name)
  if (!repoRoot) return null;
  const root = repoRoot.replaceAll("\\", "/").replace(/\/+$/, "") + "/";
  return path.toLowerCase().startsWith(root.toLowerCase()) ? path.slice(root.length) : null;
}

/**
 * The same rule as the shared sanitizer (relative, no "..", no scheme or drive, no control
 * characters), plus: no pseudo-files in angle brackets, such as Python's `<string>` or
 * SQLAlchemy's `<sqlalchemy generated … wrapper>`, which aren't files in the repository.
 */
function isSafe(file: string): boolean {
  return (
    file.length > 0 &&
    !file.startsWith("<") &&
    !file.startsWith("/") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(file) &&
    !file.split("/").includes("..") &&
    !/[\u0000-\u001f\u007f]/.test(file)
  );
}

/**
 * The first frame in the app's own code, as a repository-relative `{ file, line }`, or undefined.
 *
 * - Frames in installed libraries or the language runtime are skipped (by path, or for Java and
 *   .NET by namespace).
 * - Absolute paths are made relative by removing `repoRoot` (the `devlens.repo_root` resource
 *   attribute). An absolute path without a matching `repoRoot` is dropped, never guessed.
 * - Python prints the innermost call last, every other language first, so for Python the last
 *   qualifying frame is the one closest to the failure.
 * - Only the first 64 KiB / 500 lines are read, and lines over 1000 characters are skipped, so the
 *   work is bounded whatever an exporter sends.
 */
export function sourceFromStacktrace(
  stacktrace: string,
  repoRoot?: string,
): { file: string; line: number } | undefined {
  const lines = stacktrace.slice(0, MAX_STACK_CHARS).split(/\r?\n/, MAX_STACK_LINES);
  const python = lines.some(
    (l) => /^Traceback \(most recent call last\):/.test(l) || /^\s*File ".+", line \d+/.test(l),
  );
  const candidates: Array<{ file: string; line: number }> = [];
  for (const line of lines) {
    if (line.length > MAX_LINE_CHARS) continue;
    let frame: Frame | null = null;
    for (const pattern of PATTERNS) if ((frame = pattern(line))) break;
    if (!frame) continue;
    if (LIBRARY_PATH.test(frame.file.replaceAll("\\", "/"))) continue;
    if (frame.method && LIBRARY_NAMESPACE.test(frame.method)) continue;
    const file = relative(frame.file, repoRoot);
    if (file === null || !isSafe(file)) continue;
    candidates.push({ file, line: frame.line });
  }
  return python ? candidates.at(-1) : candidates[0];
}
