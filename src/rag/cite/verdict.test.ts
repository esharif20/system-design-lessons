import { describe, expect, it } from "vitest";
import type { Claim } from "./extract";
import { decide } from "./verdict";

const claim = (over: Partial<Claim> = {}): Claim => ({ id: "c", file: "f", chapter: 1, kind: "text", text: "t", ...over });
const evidence = [
  { id: "a", section: "Describing Load", pageStart: 29, pageEnd: 30 },
  { id: "b", section: "Describing Performance", pageStart: 32, pageEnd: 33 },
];
const sections = new Map([["describing load", { pageStart: 29, pageEnd: 31 }]]);

describe("decide", () => {
  it("is supported when the judge finds support in the cited section", () => {
    expect(decide(claim({ ref: { section: "Describing Load", page: 30 } }), { supported: true, supportingIds: ["a"], numbersMatch: null }, evidence, sections)).toEqual({ verdict: "supported", pages: [29, 30] });
  });
  it("is unsupported when the judge finds no support, or a number does not match", () => {
    expect(decide(claim(), { supported: false, supportingIds: [], numbersMatch: null }, evidence, sections).verdict).toBe("unsupported");
    expect(decide(claim({ kind: "number" }), { supported: true, supportingIds: ["a"], numbersMatch: false }, evidence, sections).verdict).toBe("unsupported");
  });
  it("is wrong_section when the support sits in another section, or the cited section does not exist", () => {
    expect(decide(claim({ ref: { section: "Describing Load" } }), { supported: true, supportingIds: ["b"], numbersMatch: null }, evidence, sections)).toEqual({ verdict: "wrong_section", pages: [32, 33] });
    expect(decide(claim({ ref: { section: "Describing Lode" } }), { supported: true, supportingIds: ["a"], numbersMatch: null }, evidence, sections).verdict).toBe("wrong_section");
  });
  it("is wrong_page when the internal PDF page is outside the cited section", () => {
    expect(decide(claim({ ref: { section: "Describing Load", page: 40 } }), { supported: true, supportingIds: ["a"], numbersMatch: null }, evidence, sections).verdict).toBe("wrong_page");
  });
  it("accepts a heading cited without its subtitle", () => {
    const ev = [{ id: "e", section: "Evolvability: Making Change Easy", pageStart: 43, pageEnd: 44 }];
    const secs = new Map([["evolvability: making change easy", { pageStart: 43, pageEnd: 44 }]]);
    expect(decide(claim({ ref: { section: "Evolvability", page: 43 } }), { supported: true, supportingIds: ["e"], numbersMatch: null }, ev, secs).verdict).toBe("supported");
    expect(decide(claim({ ref: { section: "Making Change Easy" } }), { supported: true, supportingIds: ["e"], numbersMatch: null }, ev, secs).verdict).toBe("wrong_section");
  });

  it("passes text that makes no factual claim", () => {
    expect(decide(claim({ ref: { section: "Describing Load" } }), { factual: false, supported: false, supportingIds: [], numbersMatch: null }, evidence, sections)).toEqual({ verdict: "not_a_claim", pages: [] });
  });
  it("ignores supporting ids that were not in the evidence, and matches sections however they are cased or quoted", () => {
    expect(decide(claim({ ref: { section: "describing load" } }), { supported: true, supportingIds: ["zzz", "a"], numbersMatch: null }, evidence, sections).verdict).toBe("supported");
    expect(decide(claim(), { supported: true, supportingIds: ["zzz"], numbersMatch: null }, evidence, sections).verdict).toBe("unsupported");
  });
});
