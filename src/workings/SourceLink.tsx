import { inPounds } from "@/src/contracts/money";
import type { Source } from "./facts";

// Pounds first, then the provider's own dollar figures, so the source can still be checked:
// "1.8p per GB-month (AWS lists $0.023)".
export function noteInPounds({ text, site }: Source): string {
  const listed = [...new Set(text.match(/\$\d[\d,]*(?:\.\d+)?/g) ?? [])];
  if (!listed.length) return text;
  const who = site?.replace(/ (pricing|documentation)$/, "") ?? "The source";
  return `${inPounds(text)} (${who} lists ${listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}` : listed[0]})`;
}

export function SourceLink({ source, note = true }: { source: Source; note?: boolean }) {
  if (!source.href) return <span>{noteInPounds(source)}</span>;
  return (
    <span>
      <a href={source.href} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">{source.site}<span className="sr-only"> (opens in a new tab)</span></a>
      {note && source.text && <>: {noteInPounds(source)}</>}
    </span>
  );
}
