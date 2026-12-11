"use client";
// "Take the tour" on the home page, and the once-only offer to first-time visitors. Excalidraw and the
// simulator load only when the tour opens, so the home page stays light.
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { dismissTour, tourDismissed } from "./storage";

const Tour = dynamic(() => import("./Tour").then((m) => m.Tour), { ssr: false });

export function TourLauncher({ graph, testCase, className }: { graph: DesignGraph; testCase: TestCase; className?: string }) {
  const [open, setOpen] = useState(false);
  const [acted, setActed] = useState(false);
  // The server snapshot says "already seen", so the markup carries no offer and hydrates cleanly.
  const seen = useSyncExternalStore(() => () => {}, () => tourDismissed(), () => true);
  const offer = !seen && !acted;
  const start = () => {
    setActed(true);
    setOpen(true);
  };
  return (
    <>
      <button type="button" className={className} onClick={start}>Take the tour</button>
      {offer && !open && (
        <aside className="tour-offer" aria-label="Tour offer">
          <p>New here? A one-minute tour shows the loop on a real design.</p>
          <div>
            <button type="button" className="tour-offer-yes" onClick={start}>Take the tour</button>
            <button type="button" className="tour-skip" onClick={() => { dismissTour(); setActed(true); }}>No thanks</button>
          </div>
        </aside>
      )}
      {/* The hero is its own stacking context, so the tour goes to the body to sit above the nav. */}
      {open && createPortal(<Tour graph={graph} testCase={testCase} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
