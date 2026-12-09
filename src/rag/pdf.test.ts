import { describe, expect, it } from "vitest";
import { parseOutline } from "./pdf";

describe("parseOutline", () => {
  it("reads nested outline items with their pages and depth, decoding entities", () => {
    const xml = `<pdf2xml><page number="1"><text>body &amp; more</text></page>
<outline>
<item page="7">Preface</item>
<outline>
<item page="9">Who Should Read This?</item>
</outline>
<item page="17">1. Reliable &amp; Scalable</item>
<outline>
<item page="23">Reliability</item>
<outline>
<item page="24">Hardware Faults</item>
</outline>
<item page="28">O&#8217;Neil&#x27;s Law</item>
</outline>
<item>No page</item>
</outline>
</pdf2xml>`;
    expect(parseOutline(xml)).toEqual([
      { title: "Preface", page: 7, depth: 0 },
      { title: "Who Should Read This?", page: 9, depth: 1 },
      { title: "1. Reliable & Scalable", page: 17, depth: 0 },
      { title: "Reliability", page: 23, depth: 1 },
      { title: "Hardware Faults", page: 24, depth: 2 },
      { title: "O’Neil's Law", page: 28, depth: 1 },
    ]);
  });

  it("returns nothing for a PDF without an outline", () => {
    expect(parseOutline("<pdf2xml><page number='1'></page></pdf2xml>")).toEqual([]);
  });
});

describe("readBookPdf", () => {
  it("fails with the tool and exit code only, never the tool's output", async () => {
    const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "sdm-book-test-"));
    const bad = `${dir}/not-a.pdf`;
    await writeFile(bad, "SECRET-PASSAGE this is not a PDF");
    const { readBookPdf } = await import("./pdf");
    const err = await readBookPdf(bad).then(() => null, (e: unknown) => e as Error & Record<string, unknown>);
    await rm(dir, { recursive: true });
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toMatch(/^(pdftotext|pdftohtml) failed \(exit \d+\)$/);
    expect(JSON.stringify(err, Object.getOwnPropertyNames(err))).not.toMatch(/SECRET-PASSAGE|stdout|stderr/);
    expect(err!.cause).toBeUndefined();
  });
});
