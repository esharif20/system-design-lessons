import type { Metadata } from "next";
import { LabsIndex } from "@/src/practice/lab/LabsIndex";

export const metadata: Metadata = { title: "Labs", description: "A real cache, real Postgres indexes and a real LSM-tree, run in your browser: guess, run, and see what happens." };

export default function LabsPage() {
  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto grid w-full max-w-(--frame) gap-8 px-[clamp(16px,2.5vw,40px)] pb-16 pt-6 lg:pt-8">
        <header className="grid gap-2">
          <h1 className="t-h2">Labs</h1>
          <p className="t-lede max-w-[62ch]">The simulator models how long things take. These labs run the real thing on your machine and count what it does. Pick one: each starts with a question, you guess, then run it.</p>
          <p className="t-caption">Real algorithms on your machine: not real Redis, not a database server.</p>
        </header>
        {/* Phones: the challenge tabs scroll sideways, so their right edge fades to say there is more. */}
        <div className="max-sm:[&_[role=tablist]]:pe-8 max-sm:[&_[role=tablist]]:[mask-image:linear-gradient(to_right,#000_calc(100%-3rem),transparent)]">
          <LabsIndex />
        </div>
      </div>
    </main>
  );
}
