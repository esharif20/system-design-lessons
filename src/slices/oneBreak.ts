// For tests: whether a design breaks at one load whatever the seed, without a full search for each.
// The first seed finds the load. Every other seed must hold two steps below it and fail one step above,
// which is the same as its own break being within a step. A search is about 40 runs; this is 6 a seed.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { BREAK, breaksAt, loadPoints, type LoadPoint, type Run, type Runners } from "./sweep";

export type OneBreak = { at: number; point: LoadPoint; strays: string[] }; // strays: the seeds that break elsewhere

export async function oneBreak(graph: DesignGraph, cases: readonly TestCase[], run: Run | Runners, [first, ...rest]: readonly number[] = [1, 2, 3]): Promise<OneBreak> {
  const on = (seed: number) => loadPoints(graph, cases.map((tc) => ({ ...tc, seed })), run).pointAt;
  const steps = (x: number, n: number) => Math.round((x + n * BREAK.step) * 10) / 10;
  const pointAt = on(first);
  const at = await breaksAt(pointAt);
  if (at === null) throw new Error("every check still holds at the top of the sweep");
  const strays: string[] = [];
  for (const seed of rest) {
    const there = on(seed);
    const below = steps(at, -2);
    if (below >= BREAK.from && (await there(below)).failed) strays.push(`seed ${seed} already fails at ${below}`);
    if (!(await there(steps(at, 1))).failed) strays.push(`seed ${seed} still holds at ${steps(at, 1)}`);
  }
  return { at, point: await pointAt(at), strays };
}
