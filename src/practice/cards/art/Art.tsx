import { DRAWINGS } from "./drawings";

export function Art({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" fill="none" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="mx-auto block h-18 w-full stroke-ink">
      {DRAWINGS[id]}
    </svg>
  );
}
