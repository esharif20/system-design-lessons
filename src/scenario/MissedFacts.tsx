"use client";
// GH-87: after Clarify, the facts that matter that were never asked, grouped by kind, each with the
// assumption to carry instead. Topics and assumptions only: the answers stay on the server.
import { useEffect, useRef, useState } from "react";
import type { FactTag } from "@/src/contracts";
import type { MissedFact } from "@/src/review/followUps";
import type { ScenarioApi } from "./api";

export const TAG_LABEL: Record<FactTag, string> = { functional: "What it must do", nfr: "How well it must do it", scale: "How big it is", constraint: "What it must work within" };
const ORDER: FactTag[] = ["functional", "nfr", "scale", "constraint"];

export function MissedList({ missed }: { missed: readonly MissedFact[] }) {
  if (!missed.length) return <p className="t-ui text-good">You asked about every fact that matters.</p>;
  return (
    <div className="grid gap-3">
      {ORDER.filter((t) => missed.some((m) => m.tag === t)).map((t) => (
        <section key={t} aria-label={TAG_LABEL[t]} className="grid gap-1">
          <h4 className="t-label">{TAG_LABEL[t]}</h4>
          <ul className="grid gap-1.5">
            {missed.filter((m) => m.tag === t).map((m) => (
              <li key={m.id} className="t-ui">
                <span className="text-muted">Not asked: {m.topic}.</span> {m.assume}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function MissedFacts({ api, ensureSession }: { api: ScenarioApi; ensureSession: () => Promise<string> }) {
  const [missed, setMissed] = useState<MissedFact[] | null>(null);
  const [failed, setFailed] = useState(false);
  // The caller's function may change every render; the request is made once.
  const session = useRef(ensureSession);
  useEffect(() => {
    let live = true;
    session.current()
      .then((id) => api.missed(id))
      .then((r) => live && setMissed(r.missed))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api]);
  // Nothing until it arrives, so the estimate inputs never jump; signed out or over the limit, the
  // estimates still work and this list simply stays away.
  if (failed || !missed) return null;
  return (
    <section aria-labelledby="missed-h" className="mt-6 rounded-lg border border-grid-major bg-[#f3f5f9] p-4">
      <h3 id="missed-h" className="t-title">What Clarify left open</h3>
      <p className="t-caption mt-1">An interviewer expects these asked. Carry each assumption into your estimates and say it in your notes.</p>
      <div className="mt-3"><MissedList missed={missed} /></div>
    </section>
  );
}
