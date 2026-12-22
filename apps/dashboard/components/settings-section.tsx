import type { ReactNode } from "react";

/** One section of a settings page: heading and explanation on the left, content on the right. */
export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t py-8 md:grid-cols-[18rem_minmax(0,1fr)] md:gap-10">
      <div className="grid content-start gap-1.5">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="grid min-w-0 content-start gap-4 text-sm">{children}</div>
    </section>
  );
}
