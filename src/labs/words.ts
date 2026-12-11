// Numbers said in plain words, so a result reads as a sentence before it reads as a chart.
const FRACTIONS: [number, number, string][] = [
  [1, 10, "one in ten"], [1, 5, "one in five"], [1, 4, "one in four"], [1, 3, "one in three"], [2, 5, "two in five"],
  [1, 2, "one in two"], [3, 5, "three in five"], [2, 3, "two in three"], [3, 4, "three in four"], [4, 5, "four in five"], [9, 10, "nine in ten"],
];

const TENTHS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

// The nearest honest phrase: a simple fraction when the share is within two points of it (0.74 is
// "three in four"), otherwise the tenth below it with "about", so a share is never overstated (0.85
// is "about eight in ten", not "nine in ten").
export function inWords(share: number): string {
  if (share >= 0.97) return "almost every";
  if (share <= 0.03) return "almost no";
  for (const [a, b, w] of FRACTIONS) if (Math.abs(a / b - share) <= 0.02) return w;
  const tenth = Math.floor(share * 10);
  return tenth === 0 ? "fewer than one in ten" : `about ${TENTHS[tenth]} in ten`;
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

const nf = new Intl.NumberFormat("en-GB");
const times = (v: number) => `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}×`;

// LSM: "4.2×: each byte you wrote reached disk about 4 times."
export const ampWords = (amp: number) => `${times(amp)}: each byte you wrote reached disk about ${Math.max(1, Math.round(amp))} ${Math.round(amp) === 1 ? "time" : "times"}.`;
export function ampGuessLine(guess: number, measured: number): string {
  if (Math.abs(guess - measured) / measured <= 0.15) return `You guessed ${times(guess)}: close.`;
  return `You guessed ${times(guess)}: the engine wrote ${measured > guess ? "more" : "less"} than that.`;
}

// Postgres: rows read against rows returned, said as a share of the table.
export function rowsWords(read: number, returned: number, rows: number): string {
  const whole = read >= rows * 0.95;
  return `Postgres read ${whole ? "every one of the" : ""}${whole ? " " : ""}${nf.format(read)} rows to return ${nf.format(returned)}${whole ? ": the whole table." : `: ${read <= returned * 2 ? "little more than it needed." : `${inWords(read / rows)} of the table.`}`}`;
}
export type RowsGuess = "returned" | "some" | "all";
export function rowsGuessRight(guess: RowsGuess, read: number, returned: number, rows: number): boolean {
  const all = read >= rows * 0.95;
  const few = read <= Math.max(returned * 2, returned + 50);
  return guess === "all" ? all : guess === "returned" ? few : !all && !few;
}
