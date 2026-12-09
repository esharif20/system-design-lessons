"use client";
import type { PublicReference } from "@/src/content/public";
import DecryptedText from "@/src/ui/bits/DecryptedText";
import Stack from "@/src/ui/bits/Stack";
import { useReducedMotion } from "./useReducedMotion";

type Ref = PublicReference; // no PDF pages in the browser (src/content/public.ts)

// References worst to best. Stack's own motion is skipped for people who ask for less movement.
export function RevealCards({ refs, onOpen }: { refs: Ref[]; onOpen: (id: string) => void }) {
  const ordered = [...refs].sort((a, b) => a.rank - b.rank);
  const reduced = useReducedMotion();
  return (
    <div>
      <p className="text-sm font-medium text-muted">Reference designs, worst to best</p>
      <ol className="mt-3 space-y-2">
        {ordered.map((r, i) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.id)} className="w-full border border-neutral-300 bg-white p-3 text-left transition-colors hover:border-[#004add]">
              <span className="font-mono text-xs text-neutral-500">{i + 1} of {ordered.length}</span>
              <span className="mt-1 block font-medium">
                {reduced ? r.title : <DecryptedText text={r.title} animateOn="view" speed={40} />}
              </span>
              <span className="mt-1 block text-sm text-neutral-600">Open side by side with your board</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

// The cards as a swipeable pile, for the wide reveal view.
export function RevealPile({ refs, onOpen }: { refs: Ref[]; onOpen: (id: string) => void }) {
  const ordered = [...refs].sort((a, b) => a.rank - b.rank);
  return (
    <Stack
      cards={ordered.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="grid h-full w-full place-items-center border border-neutral-300 bg-white p-4 text-center">
          <DecryptedText text={r.title} animateOn="view" />
        </button>
      ))}
    />
  );
}
