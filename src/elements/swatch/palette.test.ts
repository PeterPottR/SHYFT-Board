import { describe, expect, it } from "vitest";
import { extractPalette } from "./palette";

/** Builds an RGBA buffer from [r, g, b, a, pixelCount] runs. */
function pixels(runs: [number, number, number, number, number][]) {
  const total = runs.reduce((s, r) => s + r[4], 0);
  const px = new Uint8ClampedArray(total * 4);
  let i = 0;
  for (const [r, g, b, a, count] of runs) {
    for (let j = 0; j < count; j++, i += 4) px.set([r, g, b, a], i);
  }
  return px;
}

describe("extractPalette", () => {
  it("returns distinct colours ordered by how common they are", () => {
    const px = pixels([
      [10, 20, 200, 255, 400],
      [220, 30, 30, 255, 300],
      [30, 200, 60, 255, 200],
      [240, 220, 40, 255, 100],
      [250, 250, 250, 255, 50],
    ]);
    expect(extractPalette(px)).toEqual(["#0a14c8", "#dc1e1e", "#1ec83c", "#f0dc28", "#fafafa"]);
  });

  it("prefers a distinct colour over a near-duplicate shade, and skips transparent pixels", () => {
    const px = pixels([
      [200, 0, 0, 255, 500],
      [208, 8, 8, 255, 400], // near-duplicate red: picked only once the distinct colours are used up
      [0, 0, 200, 255, 100],
      [0, 255, 0, 10, 1000], // transparent: ignored even though it is the most common
    ]);
    expect(extractPalette(px, 2)).toEqual(["#c80000", "#0000c8"]);
    expect(extractPalette(px, 5)).toEqual(["#c80000", "#0000c8", "#d00808"]);
  });

  it("averages the pixels inside one bucket", () => {
    expect(
      extractPalette(
        pixels([
          [100, 100, 100, 255, 1],
          [102, 102, 102, 255, 1],
        ]),
      ),
    ).toEqual(["#656565"]);
  });

  it("handles an empty buffer", () => {
    expect(extractPalette(new Uint8ClampedArray(0))).toEqual([]);
  });
});
