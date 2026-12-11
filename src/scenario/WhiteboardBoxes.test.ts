import { expect, it } from "vitest";
import { reidCopies } from "@/src/whiteboard/toGraph";
import type { BoardElement } from "./board";
import { firstPerComponent, overlayBoxes } from "./WhiteboardBoxes";

const db = (id: string, x: number) => ({ id, type: "rectangle", x, y: 0, width: 100, height: 60, customData: { sdm: { id: "db", type: "database", profile: "generic", params: {} } } }) as unknown as BoardElement;

it("keys a Cmd+D copy apart from its source before reidCopies has run (no duplicate React keys)", () => {
  const boxes = overlayBoxes([db("el_db", 0), db("copy1", 200)]);
  expect(boxes.map((b) => b.sdmId)).toEqual(["db", "db"]);
  expect(new Set(boxes.map((b) => b.key)).size).toBe(2);
  expect(new Set(boxes.map((b) => `notes-${b.key}`)).size).toBe(2);
  // One Notes button per component, even while the copy still shares the id.
  expect(firstPerComponent(boxes).map((b) => b.key)).toEqual(["el_db"]);
});

it("after reidCopies the copy is its own component", () => {
  const boxes = overlayBoxes(reidCopies([db("el_db", 0), db("copy1", 200)]) as BoardElement[]);
  expect(boxes.map((b) => b.sdmId)).toEqual(["db", "db_copy1"]);
  expect(firstPerComponent(boxes)).toHaveLength(2);
});
