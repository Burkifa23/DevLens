// Plain labels here: lane-band.tsx is a client module, and this one renders on the server.
const LANES = ["Browser", "Server", "Database"] as const;

/**
 * A new project's empty graph: the three lanes a trace will fill, with nothing in them yet. It
 * shows the shape of what is coming (the click, the request, the query) in the product's own
 * language, instead of a generic "no data" box. The checklist below it says how to fill it.
 */
export function EmptyLanes() {
  return (
    <figure className="grid gap-2">
      <div aria-hidden className="overflow-hidden rounded-xl border">
        {LANES.map((lane) => (
          <div
            key={lane}
            className="flex h-14 items-center gap-4 border-b border-dashed bg-muted/30 px-4 last:border-b-0"
          >
            <span className="w-20 shrink-0 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {lane}
            </span>
            <span className="h-8 flex-1 rounded-lg border border-dashed" />
          </div>
        ))}
      </div>
      <figcaption className="text-sm text-muted-foreground">
        Your first trace appears here as soon as your app sends it: the click in the browser, the
        request on your server, the query in your database.
      </figcaption>
    </figure>
  );
}
