// Numbers said in plain words, so a result reads as a sentence before it reads as a chart.
const FRACTIONS: [number, number, string][] = [
  [1, 10, "one in ten"], [1, 5, "one in five"], [1, 4, "one in four"], [1, 3, "one in three"], [2, 5, "two in five"],
  [1, 2, "one in two"], [3, 5, "three in five"], [2, 3, "two in three"], [3, 4, "three in four"], [4, 5, "four in five"], [9, 10, "nine in ten"],
];

// The nearest simple fraction: 0.74 is "three in four".
export function inWords(share: number): string {
  if (share >= 0.97) return "almost every";
  if (share <= 0.03) return "almost no";
  if (share < 0.075) return "very few";
  if (share > 0.95) return "nineteen in twenty";
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) if (Math.abs(f[0] / f[1] - share) < Math.abs(best[0] / best[1] - share)) best = f;
  return best[2];
}

export const pct = (r: number) => `${Math.round(r * 100)}%`;

// "Three in four reads skip the database."
export const hitWords = (rate: number) => {
  const w = `${inWords(rate)} reads skip the database.`;
  return w[0].toUpperCase() + w.slice(1);
};
// "74%: three in four reads skip the database."
export const hitSentence = (rate: number) => `${pct(rate)}: ${inWords(rate)} reads skip the database.`;

// How a guess compares with what was measured, in points.
export function guessLine(guess: number, measured: number): string {
  const d = Math.round(measured * 100) - Math.round(guess * 100);
  if (Math.abs(d) <= 3) return `You guessed ${pct(guess)}: close.`;
  return `You guessed ${pct(guess)}: the real cache did ${d > 0 ? "better" : "worse"} by ${Math.abs(d)} points.`;
}
