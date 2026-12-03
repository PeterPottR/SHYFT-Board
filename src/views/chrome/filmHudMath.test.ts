import { describe, expect, it } from "vitest";
import { lensMm, nearestSlide, stripNumber } from "./filmHudMath";

describe("film HUD helpers", () => {
  const a = { x: 0, y: 0, w: 1000, h: 600 };
  const b = { x: 1200, y: 0, w: 800, h: 600 };
  const inner = { x: 100, y: 100, w: 200, h: 200 };

  it("picks the slide under the point, innermost first", () => {
    expect(nearestSlide([a, b], { x: 1500, y: 300 })).toBe(1);
    expect(nearestSlide([a, inner], { x: 150, y: 150 })).toBe(1);
  });

  it("falls back to the closest slide in the gutter", () => {
    expect(nearestSlide([a, b], { x: 1050, y: 300 })).toBe(0);
    expect(nearestSlide([a, b], { x: 1180, y: 300 })).toBe(1);
    expect(nearestSlide([], { x: 0, y: 0 })).toBe(-1);
  });

  it("maps zoom to a lens and strips scene numbers", () => {
    expect(lensMm(1)).toBe(50);
    expect(lensMm(0.96)).toBe(48);
    expect(lensMm(0.001)).toBe(1);
    expect(stripNumber("02 · Set pieces")).toBe("Set pieces");
    expect(stripNumber("Performance")).toBe("Performance");
  });
});
