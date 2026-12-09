"use client";

import CountUp from "@/src/ui/bits/CountUp";
import DecryptedText from "@/src/ui/bits/DecryptedText";
import DotGrid from "@/src/ui/bits/DotGrid";
import MagicBento from "@/src/ui/bits/MagicBento";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import SplitText from "@/src/ui/bits/SplitText";

// Every React Bits component the site uses, as it will be configured (ScrollStack is on the home page).
export function Bits() {
  return (
    <section className="space-y-8">
      <div className="box p-6">
        <h2 className="mb-3 text-lg">SplitText</h2>
        <SplitText text="Reliable, Scalable, Maintainable" tag="h3" className="text-3xl font-semibold" />
      </div>
      <div className="box p-6">
        <h2 className="mb-3 text-lg">DecryptedText (hover)</h2>
        <DecryptedText text="Data Models and Query Languages" animateOn="hover" />
      </div>
      <div className="box p-6">
        <h2 className="mb-3 text-lg">CountUp</h2>
        <span className="num text-3xl"><CountUp to={13050} separator="," /> writes/s</span>
      </div>
      <div className="box relative h-48 overflow-hidden">
        <h2 className="absolute left-6 top-4 z-10 text-lg">DotGrid</h2>
        <DotGrid />
      </div>
      <div className="box p-6">
        <h2 className="mb-3 text-lg">MagicBento</h2>
        <MagicBento
          theme="light"
          columns={3}
          items={[
            { title: "Chapter 1", description: "Reliable, Scalable, Maintainable", colSpan: 2, rowSpan: 2 },
            { title: "Chapter 2", description: "Coming" },
            { title: "Chapter 3", description: "Coming" },
          ]}
        />
      </div>
      <SpotlightCard theme="light" className="p-6">
        <h2 className="text-lg">SpotlightCard</h2>
        <p className="text-sm text-muted">Time limit <span className="num">20:00</span></p>
      </SpotlightCard>
    </section>
  );
}
