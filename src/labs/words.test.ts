import { expect, it } from "vitest";
import { guessLine, hitSentence, inWords } from "./words";

it("says a share as the nearest simple fraction", () => {
  expect(inWords(0.74)).toBe("three in four");
  expect(inWords(0.5)).toBe("one in two");
  expect(inWords(0.9)).toBe("nine in ten");
  // Never overstated: between simple fractions, the tenth below with "about".
  expect(inWords(0.85)).toBe("about eight in ten");
  expect(inWords(0.95)).toBe("about nine in ten");
  expect(inWords(0.05)).toBe("fewer than one in ten");
  expect(inWords(0.99)).toBe("almost every");
  expect(inWords(0.01)).toBe("almost no");
});

it("leads with the number, then the words", () => {
  expect(hitSentence(0.74)).toBe("74%: three in four reads skip the database.");
});

it("compares a guess in points", () => {
  expect(guessLine(0.4, 0.74)).toBe("You guessed 40%: the real cache did better by 34 points.");
  expect(guessLine(0.9, 0.74)).toBe("You guessed 90%: the real cache did worse by 16 points.");
  expect(guessLine(0.73, 0.74)).toBe("You guessed 73%: close.");
});
it("says 74, 85 and 95% honestly in the headline sentence", async () => {
  const { hitWords } = await import("./words");
  expect(hitWords(0.74)).toBe("Three in four reads skip the database.");
  expect(hitWords(0.85)).toBe("About eight in ten reads skip the database.");
  expect(hitWords(0.95)).toBe("About nine in ten reads skip the database.");
});

it("capitalises the words", async () => { const { hitWords } = await import("./words"); expect(hitWords(0.74)).toBe("Three in four reads skip the database."); });

it("says LSM write amplification and Postgres rows in words", async () => {
  const w = await import("./words");
  expect(w.ampWords(4.2)).toBe("4.2×: each byte you wrote reached disk about 4 times.");
  expect(w.ampGuessLine(2, 4.2)).toBe("You guessed 2.0×: the engine wrote more than that.");
  expect(w.ampGuessLine(4, 4.2)).toBe("You guessed 4.0×: close.");
  expect(w.rowsWords(200_000, 20, 200_000)).toBe("Postgres read every one of the 200,000 rows to return 20: the whole table.");
  expect(w.rowsWords(20, 20, 200_000)).toBe("Postgres read 20 rows to return 20: little more than it needed.");
  expect(w.rowsGuessRight("all", 200_000, 20, 200_000)).toBe(true);
  expect(w.rowsGuessRight("returned", 20, 20, 200_000)).toBe(true);
  expect(w.rowsGuessRight("some", 20, 20, 200_000)).toBe(false);
});
