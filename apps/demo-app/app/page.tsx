"use client";
import { useState, type FormEvent } from "react";
import { track } from "@devlenshq/sdk-browser";

/** POSTs a registration with the traced `fetch` that `track` passes in. */
function postRegistration(fetch: typeof window.fetch, email: string, name: string) {
  return fetch("/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, name }),
  });
}

/** Turns a register response into a short message for the status line. */
async function describe(res: Response): Promise<string> {
  if (res.status === 201) return "Registered.";
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return `${res.status}: ${body.error ?? "Request failed"}`;
}

/**
 * Demo home page. Each button is one DevLens action (`track`), so each click becomes
 * one trace: the browser span, its fetch span, and the server spans that join through
 * the `traceparent` header. The three scenarios are described in apps/demo-app/README.md.
 */
export default function Home() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  /** Runs one scenario, showing its result or a network error in the status line. */
  async function run(action: () => Promise<string>) {
    setBusy(true);
    try {
      setStatus(await action());
    } catch {
      setStatus("Network error: the request never reached the server.");
    } finally {
      setBusy(false);
    }
  }

  function onRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "");
    const name = String(form.get("name") ?? "");
    void run(async () =>
      describe(await track("Submit registration", (f) => postRegistration(f, email, name))),
    );
  }

  function onReport() {
    void run(async () => {
      const res = await track("Generate report", (f) => f("/api/report", { method: "POST" }));
      return res.ok ? "Report generated." : `${res.status}: Report failed`;
    });
  }

  // Two actions started at the same moment. Each `track` call gets its own trace, so the
  // dashboard must show two separate traces with no spans mixed up (checked in Task 11).
  function onConcurrent() {
    const stamp = Date.now();
    void run(async () => {
      const results = await Promise.all(
        ["a", "b"].map((tag) =>
          track("Submit registration (concurrent)", (f) =>
            postRegistration(
              f,
              `concurrent-${stamp}-${tag}@demo.test`,
              `Concurrent ${tag.toUpperCase()}`,
            ),
          ),
        ),
      );
      return (await Promise.all(results.map(describe))).join(" · ");
    });
  }

  const button =
    "rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-8 px-4 py-12">
      <header>
        <h1 className="text-2xl font-semibold">DevLens demo app</h1>
        <p className="mt-1 text-sm text-neutral-600">
          A tiny app with intentional bugs. Every action below is traced and sent to the DevLens
          dashboard.
        </p>
      </header>

      <form onSubmit={onRegister} className="flex flex-col gap-3">
        <h2 className="font-medium">Register</h2>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            className="rounded-md border border-neutral-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Name
          <input name="name" required className="rounded-md border border-neutral-300 px-3 py-2" />
        </label>
        <button type="submit" disabled={busy} className={button}>
          Register
        </button>
        <p className="text-xs text-neutral-500">
          Register the same email twice to cause a duplicate-email error (409).
        </p>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="font-medium">Other scenarios</h2>
        <button type="button" onClick={onReport} disabled={busy} className={button}>
          Generate report
        </button>
        <button type="button" onClick={onConcurrent} disabled={busy} className={button}>
          Register twice concurrently
        </button>
      </section>

      <p role="status" className="min-h-6 text-sm">
        {status}
      </p>
    </main>
  );
}
