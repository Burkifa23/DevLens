import type { ReactNode } from "react";
import { DocsNav } from "@/components/docs-nav";
import { SiteHeader } from "@/components/site-header";

/** /docs: public documentation (no sign-in), with the page list beside the text on wide screens. */
export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <div className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-20 pt-4 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-12 md:pt-10">
        <aside className="min-w-0">
          <DocsNav />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}
