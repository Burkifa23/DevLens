import { ImageResponse } from "next/og";

// The link preview (Open Graph and X/Twitter) for every page that doesn't set its own: the
// explorer's picture of a failure in one line. Colours are the dark theme's tokens (globals.css)
// in hex, because the image renderer doesn't read CSS variables or oklch.
export const alt = "DevLens: follow a failure from the click to the database.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = {
  bg: "#0a0a0a",
  card: "#171717",
  border: "#262626",
  fg: "#fafafa",
  muted: "#a1a1a1",
  fail: "#ff6467",
  browser: "#43b2e1",
  http: "#ab91f2",
  fn: "#55bfb3",
  db: "#e8a95c",
};

/** The demo's failing path, one step per lane, the last one where it broke. */
const STEPS = [
  { lane: "Browser", label: "Submit registration", color: C.browser },
  { lane: "Server", label: "POST /api/register", color: C.http },
  { lane: "Function", label: "registerUser", color: C.fn },
  { lane: "Database", label: "DemoUser.create P2002", color: C.db, failed: true },
];

/** Renders the 1200×630 preview image at build time. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: C.bg,
        color: C.fg,
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 700 }}
      >
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none">
          <circle cx="10.5" cy="10.5" r="8" stroke={C.fg} strokeWidth="1.75" />
          <path d="M16.3 16.3 21 21" stroke={C.fg} strokeWidth="2" strokeLinecap="round" />
          <path d="M5.5 7.5h3.5" stroke={C.browser} strokeWidth="2" strokeLinecap="round" />
          <path d="M9 10.5h3.5" stroke={C.http} strokeWidth="2" strokeLinecap="round" />
          <path d="M12.5 13.5h1" stroke={C.db} strokeWidth="2" strokeLinecap="round" />
          <circle cx="15.2" cy="13.5" r="1.3" fill={C.fg} />
        </svg>
        DevLens
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div
          style={{
            fontSize: 68,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -2,
            maxWidth: 980,
          }}
        >
          Follow a failure from the click to the database.
        </div>
        <div style={{ fontSize: 28, color: C.muted, maxWidth: 940 }}>
          Trace each request through your server to the query that broke, then hand the evidence to
          your AI agent.
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {STEPS.map((step, i) => (
          <div key={step.label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {i > 0 && <div style={{ width: 20, height: 2, background: C.border }} />}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                padding: "14px 18px",
                borderRadius: 12,
                background: C.card,
                border: `2px solid ${step.failed ? C.fail : C.border}`,
                borderLeft: `6px solid ${step.color}`,
              }}
            >
              <div style={{ fontSize: 17, color: step.failed ? C.fail : C.muted }}>
                {step.failed ? `${step.lane} · failed` : step.lane}
              </div>
              <div style={{ fontSize: 22, fontFamily: "monospace" }}>{step.label}</div>
            </div>
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
