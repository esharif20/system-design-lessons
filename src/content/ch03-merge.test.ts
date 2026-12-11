// Chapter 3's merge stepper (sstable scene): Fig 3-4's segments merged one key at a time.
import { expect, it } from "vitest";
import { MERGED, mergeAt } from "@/content/ddia-1e/ch03/scenes/sstable";

it("emits the merged keys in order, ending at Fig 3-4's output", () => {
  expect(mergeAt(9).out).toEqual(MERGED);
  expect(mergeAt(2).out).toEqual(["handbag", "handcuffs"]);
});

it("moves only the winning file's pointer, and on a clash takes the newest copy and skips the rest", () => {
  const one = mergeAt(1);
  expect(one.at).toEqual({ s1: 1, s2: 0, s3: 0 });
  expect(one.took).toEqual({ s1: [0], s2: [], s3: [] });
  const three = mergeAt(3);
  expect(three.out[2]).toBe("handful");
  expect(three.at).toEqual({ s1: 2, s2: 2, s3: 1 });
  expect(three.took).toEqual({ s1: [], s2: [], s3: [0] });
  expect(three.dropped).toEqual({ s1: [1], s2: [1], s3: [] });
});

it("the map's example counts match its pins", async () => {
  const { MAP_COUNTS } = await import("@/content/ddia-1e/ch03/scenes/index-shapes");
  expect(MAP_COUNTS).toEqual({ band: 11, rect: 7, bandN: 7, rectN: 4 });
});
