import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import Link from "next/link";
import { DocPage, H2 } from "@/components/doc-page";
import { SHORTCUTS } from "@/lib/shortcuts";

export const metadata: Metadata = docMetadata("/docs/reading-a-trace");

/**
 * /docs/reading-a-trace: the trace list, the verdict, the graph's marks, the walk-through, the
 * timeline.
 */
export default function ReadingATrace() {
  return (
    <DocPage
      href="/docs/reading-a-trace"
      title="Reading a trace"
      lead="Start from the list, open a failure, and read it top to bottom: the verdict says where it broke, the graph shows how it got there, the walk-through explains it in words."
    >
      <H2 id="trace-list">The trace list</H2>
      <p>
        Each project lists its traces, newest first. A failed row says <strong>what broke</strong>:
        the step where the failure ended and its error code, for example{" "}
        <code>DemoUser.create P2002</code>, so you can tell failures apart without opening each one.
        Times read &ldquo;5 min ago&rdquo;; hover for the exact time in UTC.
      </p>
      <ul>
        <li>
          <strong>All</strong>: every trace. The search box finds traces by any step&apos;s name.
        </li>
        <li>
          <strong>Failed only</strong>: just the failures.
        </li>
        <li>
          <strong>By failure</strong>: one row per thing that broke, with how many times and how
          recently. Five identical <code>DemoUser.create P2002</code> failures are one bug, so they
          are one row; it opens the newest.
        </li>
      </ul>
      <p>
        With <strong>Live updates on</strong>, the list refreshes itself every three seconds while
        the tab is visible. The projects page shows how many traces failed in each project in the
        last 24 hours, and when each last received a trace.
      </p>

      <H2 id="verdict">The verdict</H2>
      <p>
        Under the title of a failed trace, one line answers the first question before you click
        anything:
      </p>
      <p>
        <em>
          Broke at DemoUser.create · P2002 · Unique constraint failed on the constraint:
          `DemoUser_email_key` · registration.ts:14
        </em>
      </p>
      <p>
        That is the <strong>root cause</strong>: the deepest step that failed. Errors usually bubble
        up (the database fails, so the function fails, so the request fails), and the deepest one is
        closest to where it started. It is the place to start looking, not proof.
      </p>

      <H2 id="graph">The graph</H2>
      <p>
        Every step is a card, placed in the lane where it ran and in the order it started, left to
        right. Lines join each step to the one that called it.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">You see</th>
              <th scope="col">It means</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Lanes: Browser, Server, Database</td>
              <td>Where each step ran.</td>
            </tr>
            <tr>
              <td>
                The one filled card, tagged <strong>Root cause</strong>
              </td>
              <td>Where the failure started: the deepest failed step.</td>
            </tr>
            <tr>
              <td>A red dashed line</td>
              <td>The failing path, from the click to the root cause.</td>
            </tr>
            <tr>
              <td>
                A red chip such as <code>409</code> or <code>P2002</code>
              </td>
              <td>The HTTP status or database error code the step failed with.</td>
            </tr>
            <tr>
              <td>
                A label on a line, such as <code>POST /api/register → 409</code>
              </td>
              <td>A request or query that crossed lanes, with its result.</td>
            </tr>
            <tr>
              <td>A dashed card border</td>
              <td>
                This step&apos;s parent never arrived (for example, the tab closed before the
                browser sent it).
              </td>
            </tr>
            <tr>
              <td>
                <code>+3</code> under a card
              </td>
              <td>
                Three steps are hidden. Double-click the card, or use the side panel, to show them.
              </td>
            </tr>
            <tr>
              <td>
                <strong>Export</strong> under a card
              </td>
              <td>You picked this step for a custom export with Shift-click.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        <strong>Focus failing path</strong>, in the graph&apos;s corner (on by default for failed
        traces), hides everything that isn&apos;t on the way to the root cause. Large traces start
        with their successful branches collapsed. Drag to pan, scroll or pinch to zoom, and use the
        arrow keys to move between cards.
      </p>

      <H2 id="inspector">The side panel</H2>
      <p>
        Click a card to see its details: kind, status, duration, start time, the recorded source
        location (a link to the exact line on GitHub when the project has a repository and your
        server reports its commit, see{" "}
        <Link href="/docs/quickstart#source-links">source links</Link>), which key sent it, the
        error and its attributes. It opens on the root cause. Clicking only shows details; it never
        changes what gets exported.
      </p>

      <H2 id="walk-through">The walk-through</H2>
      <p>
        <strong>Walk through</strong> tells the failing path as a short story, one step per card,
        from the click to the root cause, with the recorded evidence under each step (kind,
        duration, code, file and line). Every sentence is built from recorded fields only: nothing
        is guessed and no AI writes it. <strong>Replay</strong>, in the walk-through panel, plays
        the steps by itself (it stays put if your system asks for reduced motion).
      </p>

      <H2 id="timeline">The timeline</H2>
      <p>
        <strong>Timeline</strong> shows the same steps as bars against a time axis: when each
        started and how long it took; the root cause is the one red bar. Use it when the question is
        &ldquo;what was slow&rdquo; rather than &ldquo;what broke&rdquo;. The walk-through works
        here too: each step&apos;s row lights up in turn. On phones, traces open on the timeline,
        with the graph one tap away.
      </p>

      <H2 id="moving-between-failures">Moving between failures</H2>
      <p>
        <strong>Newer failure</strong> and <strong>Older failure</strong>, above the title, open the
        neighbouring failed trace in the same project, skipping successful ones.
      </p>

      <H2 id="keyboard">Keyboard shortcuts</H2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Key</th>
              <th scope="col">Does</th>
            </tr>
          </thead>
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.key}>
                <td>
                  <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {s.key}
                  </kbd>
                </td>
                <td>{s.does}</td>
              </tr>
            ))}
            <tr>
              <td>
                <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                  Arrow keys
                </kbd>
              </td>
              <td>Move between cards</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Shortcuts never fire while you type in a field, and never take over Cmd, Ctrl or Alt
        combinations.
      </p>
      <p>
        Ready to fix it? <Link href="/docs/ai-agents">Hand the failure to your AI agent</Link>.
      </p>
    </DocPage>
  );
}
