import { describe, expect, it } from "vitest";
import { bandHeights, imagesInOrder, moveTile, tileWidths } from "./strip";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("colour script strip", () => {
  it("tile widths sum to 100 %", () => {
    for (const n of [1, 3, 7, 12]) expect(sum(tileWidths(n))).toBeCloseTo(100, 9);
    expect(tileWidths(0)).toEqual([]);
  });
  it("bands are 60/30/10 and renormalise for fewer colours", () => {
    expect(bandHeights(5)).toEqual([60, 30, 10]);
    expect(sum(bandHeights(2))).toBeCloseTo(100, 9);
    expect(bandHeights(1)).toEqual([100]);
    expect(bandHeights(0)).toEqual([]);
  });
  it("moves tiles and ignores moves off the ends", () => {
    expect(moveTile(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveTile(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    const t = ["a", "b"];
    expect(moveTile(t, 0, -1)).toBe(t);
  });
  it("orders images left to right and skips other cards", () => {
    expect(
      imagesInOrder([
        { id: "c", type: "image", x: 500, y: 0 },
        { id: "n", type: "note", x: 0, y: 0 },
        { id: "a", type: "image", x: 10, y: 50 },
        { id: "b", type: "image", x: 200, y: -40 },
      ]),
    ).toEqual(["a", "b", "c"]);
  });
});
