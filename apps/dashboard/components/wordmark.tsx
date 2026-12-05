import Link from "next/link";
import { cn } from "cn";

/**
 * The DevLens mark: a lens whose inside is a tiny trace graph. Three strokes step down from the
 * Browser lane to the Server lane to the Database lane, in those lanes' colours, ending in a dot
 * where the path stops, which is the explorer's picture of a request in miniature. It reuses the
 * kind tokens, so it follows light and dark mode, and it is decorative (`aria-hidden`): the text
 * "DevLens" beside it carries the name.
 */
export function LensMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-6 shrink-0", className)}>
      <circle cx="10.5" cy="10.5" r="8" stroke="currentColor" strokeWidth="1.75" />
      <path d="M16.3 16.3 21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M5.5 7.5h3.5" stroke="var(--kind-browser)" strokeWidth="2" strokeLinecap="round" />
      <path d="M9 10.5h3.5" stroke="var(--kind-http)" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 13.5h1" stroke="var(--kind-database)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="15.2" cy="13.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

/**
 * The mark and the name, linking home. Used in every page header so the brand sits in one place.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        "inline-flex items-center gap-2 font-heading text-lg font-bold tracking-tight no-underline",
        className,
      )}
    >
      <LensMark />
      DevLens
    </Link>
  );
}
