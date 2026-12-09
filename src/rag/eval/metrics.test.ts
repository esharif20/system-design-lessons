import { describe, expect, it } from "vitest";
import { firstRelevantRank, scoreArm } from "./metrics";

const span = (a: number, b = a) => ({ pageStart: a, pageEnd: b });

describe("firstRelevantRank", () => {
  it("is the 1-based rank of the first hit whose pages overlap an answer page", () => {
    expect(firstRelevantRank([span(1), span(9, 11), span(30)], [10])).toBe(2);
    expect(firstRelevantRank([span(1), span(2)], [10])).toBeNull();
    expect(firstRelevantRank([], [10])).toBeNull();
  });
  it("only looks at the top 10", () => {
    expect(firstRelevantRank([...Array.from({ length: 10 }, () => span(1)), span(10)], [10])).toBeNull();
  });
});

describe("scoreArm", () => {
  it("gives recall@1/5/10 as the share of questions answered by then, and MRR@10", () => {
    // Worked by hand: ranks 1, 3, 7 and none over four questions.
    const qs = [{ id: "a", pages: [5] }, { id: "b", pages: [5] }, { id: "c", pages: [5] }, { id: "d", pages: [5] }];
    const pad = (n: number) => Array.from({ length: n }, () => span(1));
    const score = scoreArm(
      [
        { id: "a", ranked: [span(5)] },
        { id: "b", ranked: [...pad(2), span(5)] },
        { id: "c", ranked: [...pad(6), span(4, 6)] },
        { id: "d", ranked: pad(10) },
      ],
      qs,
    );
    expect(score.recall1).toBe(0.25);
    expect(score.recall5).toBe(0.5);
    expect(score.recall10).toBe(0.75);
    expect(score.mrr).toBeCloseTo((1 + 1 / 3 + 1 / 7 + 0) / 4, 10); // 0.369047...
    expect(score.ranks).toEqual({ a: 1, b: 3, c: 7, d: null });
  });
  it("counts a question with no result as a miss", () => {
    expect(scoreArm([], [{ id: "a", pages: [1] }])).toMatchObject({ recall10: 0, mrr: 0, ranks: { a: null } });
  });
});
