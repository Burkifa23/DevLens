/**
 * A file path that wraps only after a "/" (`<wbr>`), so a long path breaks between folders
 * ("apps/demo-app/services/ registration.ts:14") instead of in the middle of a name.
 */
export function PathText({ path }: { path: string }) {
  const parts = path.split("/");
  return (
    <span>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && (
            <>
              /<wbr />
            </>
          )}
        </span>
      ))}
    </span>
  );
}
