import { describe, expect, it } from "vitest";
import { gbpMonth, inPounds, textInPounds } from "./money";

describe("dollar amounts in text", () => {
  it("read as the same pounds as the check beside them", () => {
    for (const usd of [1100, 3900, 14_000, 311_000]) expect(inPounds(`must cost under $${usd.toLocaleString("en-GB")} a month.`)).toBe(`must cost under ${gbpMonth(usd)} a month.`);
    expect(inPounds("monthly cost below $3900")).toBe("monthly cost below £2,989");
  });
  it("keep a rough figure rough, and a tiny one readable", () => {
    expect(inPounds("about $311,000 a month")).toBe("about £238,000 a month");
    expect(inPounds("About $2,100 of everything else")).toBe("About £1,610 of everything else");
    expect(inPounds("$0.0002 each, or $0.006, at $3 a million.")).toBe("0.015p each, or 0.46p, at £2.30 a million.");
  });
  it("leave everything else alone, however deep the text is", () => {
    expect(inPounds("WHERE id = $id AND £5")).toBe("WHERE id = $id AND £5");
    expect(textInPounds({ a: [{ b: "$1,305", n: 3900, u: undefined }], ok: true })).toEqual({ a: [{ b: "£1,000", n: 3900, u: undefined }], ok: true });
  });
});
