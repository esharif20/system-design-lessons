import type { Source } from "./facts";

export function SourceLink({ source, note = true }: { source: Source; note?: boolean }) {
  if (!source.href) return <span>{source.text}</span>;
  return (
    <span>
      <a href={source.href} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">{source.site}<span className="sr-only"> (opens in a new tab)</span></a>
      {note && source.text && <>: {source.text}</>}
    </span>
  );
}
