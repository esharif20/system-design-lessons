import { expect, it } from "vitest";
import { guessLine, hitSentence, inWords } from "./words";

it("says a share as the nearest simple fraction", () => {
  expect(inWords(0.74)).toBe("three in four");
  expect(inWords(0.5)).toBe("one in two");
  expect(inWords(0.9)).toBe("nine in ten");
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
it("capitalises the words", async () => { const { hitWords } = await import("./words"); expect(hitWords(0.74)).toBe("Three in four reads skip the database."); });
