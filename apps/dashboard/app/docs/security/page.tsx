import type { Metadata } from "next";
import { docMetadata } from "@/lib/docs-nav";
import { DocPage, H2 } from "@/components/doc-page";

export const metadata: Metadata = docMetadata("/docs/security");

/**
 * /docs/security: the three credentials, what is stored and never stored, limits, and honest
 * caveats.
 */
export default function Security() {
  return (
    <DocPage
      href="/docs/security"
      title="Security and privacy"
      lead="DevLens is built to record what went wrong without recording who it happened to. This page says exactly what it keeps, what it refuses to keep, and where its limits are."
    >
      <H2 id="keys">Three keys, three jobs</H2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Key</th>
              <th scope="col">Where it lives</th>
              <th scope="col">What it can do</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                Public key <code>pk_…</code>
              </td>
              <td>Browser code. Anyone can see it.</td>
              <td>Send browser spans, only from your project&apos;s allowed origins.</td>
            </tr>
            <tr>
              <td>
                Secret key <code>sk_…</code>
              </td>
              <td>Your server&apos;s environment only.</td>
              <td>
                Send any spans. Shown once, stored as a hash; replace it from Keys &amp; settings if
                lost or leaked (the old one stops at once).
              </td>
            </tr>
            <tr>
              <td>
                Read token <code>rt_…</code>
              </td>
              <td>Your AI agent&apos;s MCP settings.</td>
              <td>
                Read one project&apos;s traces. Never writes. Shown once, stored as a hash;
                replacing it stops the old one at once.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Because the public key is public, anyone can send browser spans that <em>claim</em> to come
        from your app. The dashboard labels every span with the key that sent it, and treats browser
        spans as claims: they never get links to your code.
      </p>

      <H2 id="accounts">Your DevLens account</H2>
      <ul>
        <li>
          Log in with email and password, or with GitHub when this dashboard has it set up. GitHub
          logins use your GitHub account&apos;s <strong>verified</strong> primary email, and join
          the DevLens account with that email.
        </li>
        <li>
          Passwords are stored only as bcrypt hashes. After 5 wrong passwords, an account waits 15
          minutes.
        </li>
        <li>
          Forgot your password? <strong>Forgot password</strong> on the login page emails you a link
          that works once, for one hour. Setting a new password logs out every session. Confirm
          links work for 24 hours. DevLens stores only a hash of each link, and sends the emails
          through Resend, which receives your address and the message.
        </li>
        <li>
          Confirm your email from the link we send after sign-up. Until you do, logging in with
          GitHub on the same address removes the account&apos;s password and ends its sessions, so
          nobody can sign up with your address before you and keep access.
        </li>
        <li>
          A login lasts 7 days, renewed while you use it. <strong>Log out everywhere</strong>, on
          your Account page, ends every session on every device at once: use it after losing a
          laptop or using a shared computer.
        </li>
      </ul>

      <H2 id="never-stored">What is never stored</H2>
      <ul>
        <li>
          Request and response bodies, form values, cookies and headers (other than the trace link).
        </li>
        <li>
          Database queries and their arguments. A database step keeps only the table and operation,
          such as <code>DemoUser.create</code> or <code>INSERT users</code>; with OpenTelemetry, the
          SQL text it records is dropped on arrival.
        </li>
        <li>
          URL query strings and fragments: <code>/api/search?q=alice</code> is stored as{" "}
          <code>/api/search</code>.
        </li>
        <li>
          The long form of database errors, which can echo the failing call with its values. Prisma
          errors keep only the code and the last line, for example{" "}
          <code>P2002: Unique constraint failed on the constraint: `User_email_key`</code>;
          OpenTelemetry errors keep only their first line, with quoted values hidden (
          <code>Duplicate entry &apos;…&apos;</code>).
        </li>
      </ul>

      <H2 id="stored">What is stored</H2>
      <p>
        For each step: its name, kind, start time, duration, status, error message, source{" "}
        <code>file:line</code>, and a short allowlist of attributes (HTTP method, path and status,
        database model and operation, commit). Every span is cleaned twice, when it arrives and
        again when it is exported:
      </p>
      <ul>
        <li>
          email addresses, bearer tokens and <code>password=…</code>, <code>token=…</code> style
          pairs are replaced with <code>[redacted]</code>;
        </li>
        <li>long text is cut to 500 characters;</li>
        <li>unknown fields are rejected, and unsafe source paths are dropped.</li>
      </ul>
      <p>
        Redaction is best effort and can&apos;t recognise every piece of personal data. Use fixed
        names for actions and spans, never put personal data into error messages, and look at a few
        exports from your own app before relying on it.
      </p>

      <H2 id="access">Who can see a trace</H2>
      <p>
        Traces belong to the project, and only the project&apos;s owner can open them. Someone
        else&apos;s project or trace looks exactly like one that doesn&apos;t exist. The AI export
        is built on the server from your own trace only, and is never cached.
      </p>

      <H2 id="limits">Limits</H2>
      <ul>
        <li>
          Up to 600 spans per minute per project. Beyond that the dashboard answers 429 and the SDKs
          pause for a minute.
        </li>
        <li>Up to 1 MiB and 500 spans per request.</li>
        <li>Agents (read tokens) can make up to 60 requests per minute per project.</li>
      </ul>
      <p>
        These are conservative defaults for a student project, not a measured production capacity.
        Retention, key rotation and abuse controls for wider use are not built yet.
      </p>

      <H2 id="your-app">Your app comes first</H2>
      <p>
        The DevLens SDKs are written so that telemetry can never break your app: every piece runs
        inside error handling, sending happens in the background and is never awaited by your code,
        and memory is capped (500 spans or 1 MiB waiting to send). OpenTelemetry&apos;s exporters
        work the same way, in the background with bounded queues. If the dashboard is down, steps
        are dropped and your app behaves exactly as before.
      </p>
    </DocPage>
  );
}
