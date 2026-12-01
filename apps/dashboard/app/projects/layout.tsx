import { AppHeader } from "@/components/app-header";

/** Every signed-in page (/projects and below) shares one header: wordmark, Projects, Log out. */
export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppHeader />
      {children}
    </>
  );
}
