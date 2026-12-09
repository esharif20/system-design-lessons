"use client";

import Link from "next/link";
import { useScenarioStars } from "@/src/book/progress";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";

export type ScenarioCard = { id: string; title: string; kind: "classic" | "ai_native"; timeLimitMin: number; href: string };

function Card({ s }: { s: ScenarioCard }) {
  const stars = useScenarioStars(s.id);
  return (
    <SpotlightCard theme="light" className="h-full p-6">
      <Link href={s.href} className="block h-full">
        <p className="num text-xs uppercase text-accent">{s.kind === "classic" ? "Classic" : "AI-native"}</p>
        <h3 className="mt-2 text-xl font-semibold">{s.title}</h3>
        <div className="mt-6 flex items-center justify-between text-sm text-muted">
          <span>Time limit <span className="num text-ink">{s.timeLimitMin}:00</span></span>
          <span className="num" aria-label={stars === null ? "Not attempted" : `${stars} of 3 stars`}>{[0, 1, 2].map((i) => (stars !== null && i < stars ? "★" : "☆")).join("")}</span>
        </div>
      </Link>
    </SpotlightCard>
  );
}

export function EndCards({ scenarios }: { scenarios: ScenarioCard[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {scenarios.map((s) => <Card key={s.id} s={s} />)}
    </div>
  );
}
