"use client";
// "Take the tour" on the home page, and the once-only offer to first-time visitors. Both open the
// guided first run on the real board (GH-108).
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { GUIDED_HREF } from "@/src/home/loop";
import { dismissTour, tourDismissed } from "./storage";

export function TourLauncher({ className }: { className?: string }) {
  const [acted, setActed] = useState(false);
  // The server snapshot says "already seen", so the markup carries no offer and hydrates cleanly.
  const seen = useSyncExternalStore(() => () => {}, () => tourDismissed(), () => true);
  const answer = () => {
    dismissTour();
    setActed(true);
  };
  return (
    <>
      <Link href={GUIDED_HREF} prefetch={false} className={className} onClick={answer}>Take the tour</Link>
      {!seen && !acted && (
        <aside className="tour-offer" aria-label="Tour offer">
          <p>New here? Connect a real design yourself, run it, then break it. It takes about three minutes.</p>
          <div>
            <Link href={GUIDED_HREF} prefetch={false} className="tour-offer-yes" onClick={answer}>Take the tour</Link>
            <button type="button" className="tour-skip" onClick={answer}>No thanks</button>
          </div>
        </aside>
      )}
    </>
  );
}
