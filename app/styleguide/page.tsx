import { notFound } from "next/navigation";
import { Bits } from "./Bits";

const SCALE = [
  ["Display", "text-6xl font-bold tracking-[-0.03em]"],
  ["H1", "text-4xl font-semibold"],
  ["H2", "text-2xl font-semibold"],
  ["H3", "text-lg font-medium"],
  ["Body", "text-base"],
  ["Small", "text-sm text-muted"],
] as const;

const COLOURS = [
  ["paper", "#fcfdff"], ["ink", "#14181f"], ["muted", "#5e6e82"], ["faint", "#a3b1c6"],
  ["grid-fine", "#ebf0f5"], ["grid-major", "#d4dce8"], ["accent", "#004add"], ["gold", "#9a6700"],
  ["good", "#15803d"], ["bad", "#c2410c"],
] as const;

export default function Styleguide() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="paper-grid flex-1 px-4 py-12">
      <div className="mx-auto max-w-5xl space-y-12">
        <h1 className="text-4xl">Styleguide<span className="text-accent">.</span></h1>
        <section className="box space-y-3 p-6">
          <h2 className="text-lg">Type scale</h2>
          {SCALE.map(([name, cls]) => (
            <p key={name} className={cls}>{name}: Design the system. Then run it.</p>
          ))}
          <p className="num">Numbers are mono: p99 230.3 ms, 13,050 writes/s</p>
        </section>
        <section className="box p-6">
          <h2 className="mb-3 text-lg">Colours</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {COLOURS.map(([name, hex]) => (
              <li key={name} className="border border-grid-major">
                <div className="h-12" style={{ background: hex }} />
                <div className="p-2 text-xs"><div>{name}</div><div className="num text-muted">{hex}</div></div>
              </li>
            ))}
          </ul>
        </section>
        <Bits />
      </div>
    </main>
  );
}
