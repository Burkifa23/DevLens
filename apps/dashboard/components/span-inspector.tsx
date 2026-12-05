"use client";

import { AlertCircle, CheckCircle2, ExternalLink } from "lucide-react";
import type { StoredSpan } from "@devlenshq/shared";
import { Button } from "@/components/ui/button";
import { PathText } from "@/components/path-text";
import { formatTime } from "@/lib/format";
import { formatDuration, KIND_STYLE } from "@/components/span-node";

/**
 * Side panel showing the inspected span (the root cause until another is clicked): name, kind,
 * status, duration, error, source, provenance and attributes.
 *
 * Everything shown is telemetry sent by SDKs, so it is rendered as plain text (React escapes
 * it) and is never treated as markup or instructions. The source is a link only when the
 * server built one in `sourceLinks` (lib/context.ts `sourceUrl`, server-secret spans only);
 * the browser never builds links itself.
 */
export function SpanInspector({
  spans,
  sourceLinks,
  collapsible,
  collapsed,
  onToggleCollapse,
}: {
  /** The span(s) to show, root first: in practice the one being inspected. */
  spans: StoredSpan[];
  /** Span id → validated GitHub URL, built on the server. */
  sourceLinks: Record<string, string>;
  /** Ids of spans that have children (so collapsing them means something). */
  collapsible: Set<string>;
  collapsed: Set<string>;
  onToggleCollapse: (id: string) => void;
}) {
  if (spans.length === 0) {
    return (
      <aside
        data-testid="inspector"
        aria-label="Span details"
        className="rounded-lg border p-4 text-sm text-muted-foreground"
      >
        Click a span to see its details.
        {/* Shift-click needs a keyboard, so this part is left out on touch screens. */}
        <span className="pointer-coarse:hidden">
          {" "}
          Shift-click (or Shift+Enter) picks spans for a custom export.
        </span>
      </aside>
    );
  }

  return (
    <aside
      data-testid="inspector"
      aria-label="Span details"
      className="grid content-start gap-4 rounded-lg border p-4 text-sm"
    >
      {spans.length > 1 && <p className="font-medium">{spans.length} spans selected</p>}
      {spans.map((span) => (
        <SpanDetails
          key={span.id}
          span={span}
          sourceLink={sourceLinks[span.id]}
          canCollapse={collapsible.has(span.id)}
          isCollapsed={collapsed.has(span.id)}
          onToggleCollapse={() => onToggleCollapse(span.id)}
        />
      ))}
    </aside>
  );
}

function SpanDetails({
  span,
  sourceLink,
  canCollapse,
  isCollapsed,
  onToggleCollapse,
}: {
  span: StoredSpan;
  sourceLink: string | undefined;
  canCollapse: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const kind = KIND_STYLE[span.kind];
  const KindIcon = kind.icon;
  const failed = span.status === "error";
  const httpStatus = span.attributes.httpStatus;
  const source = span.source && `${span.source.file}:${span.source.line}`;
  const otherAttributes = Object.entries(span.attributes).filter(([key]) => key !== "httpStatus");

  return (
    <section className="grid gap-3 border-b pb-4 last:border-b-0 last:pb-0" aria-label={span.name}>
      <h2 className="font-semibold break-words">{span.name}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <dt className="text-muted-foreground">Kind</dt>
        <dd className="flex items-center gap-1.5">
          <KindIcon aria-hidden className={`size-4 ${kind.text}`} /> {kind.label}
        </dd>

        <dt className="text-muted-foreground">Status</dt>
        <dd className="flex items-center gap-1.5">
          {failed ? (
            <>
              <AlertCircle aria-hidden className="size-4 text-status-error" />{" "}
              <span className="text-status-error">Error</span>
            </>
          ) : (
            <>
              <CheckCircle2 aria-hidden className="size-4 text-muted-foreground" /> OK
            </>
          )}
          {typeof httpStatus === "number" && (
            <span className="text-muted-foreground">· HTTP {httpStatus}</span>
          )}
        </dd>

        <dt className="text-muted-foreground">Duration</dt>
        <dd>{formatDuration(span.durationMs)}</dd>

        <dt className="text-muted-foreground">Started</dt>
        <dd className="text-xs">
          <time dateTime={span.startTime}>{formatTime(span.startTime)}</time>
        </dd>

        <dt className="text-muted-foreground">Source</dt>
        <dd className="min-w-0 font-mono text-xs">
          {source === undefined ? (
            <span className="font-sans text-sm text-muted-foreground">Not captured</span>
          ) : sourceLink ? (
            <a
              href={sourceLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-4"
            >
              <PathText path={source} /> <ExternalLink aria-hidden className="size-3 shrink-0" />
              <span className="sr-only">(opens GitHub in a new tab)</span>
            </a>
          ) : (
            <PathText path={source} />
          )}
        </dd>

        <dt className="text-muted-foreground">Sent with</dt>
        <dd>
          {span.ingestSource === "server-secret" ? "Secret key (server)" : "Public key (browser)"}
          <span className="block text-xs text-muted-foreground">
            {span.ingestSource === "server-secret"
              ? "Sent by a server holding the project's secret key."
              : "Anyone with the public key can send these, so treat it as a claim."}
          </span>
        </dd>
      </dl>

      {span.errorMessage !== undefined && (
        <div className="grid gap-1">
          <span className="text-muted-foreground">Error</span>
          <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">
            {span.errorMessage}
          </pre>
        </div>
      )}
      {failed && span.errorMessage === undefined && (
        <p className="text-xs text-muted-foreground">
          No exception was captured for this span. It is flagged because the request or a child
          operation failed.
        </p>
      )}

      {otherAttributes.length > 0 && (
        <div className="grid gap-1">
          <span className="text-muted-foreground">Attributes</span>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs">
            {otherAttributes.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">{key}</dt>
                <dd className="break-all">{String(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {canCollapse && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={onToggleCollapse}
        >
          {isCollapsed ? "Expand children" : "Collapse children"}
        </Button>
      )}
    </section>
  );
}
