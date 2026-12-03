import { describe, expect, it } from "vitest";
import { fitAspect, hfov, nextAspect, ratioOf, safeArea } from "./optics";

describe("shot-frame optics", () => {
  it("horizontal FOV matches the lens charts", () => {
    expect(hfov(35, "FF")).toBeCloseTo(54.4, 1);
    expect(hfov(24, "S35")).toBeCloseTo(54.8, 1);
    expect(Math.round(hfov(24, "S35"))).toBe(55);
    expect(hfov(50, "FF")).toBeCloseTo(39.6, 1);
  });
  it("parses aspect labels", () => {
    expect(ratioOf("16:9")).toBeCloseTo(1.7778, 4);
    expect(ratioOf("2.39")).toBe(2.39);
    expect(ratioOf("9:16")).toBeCloseTo(0.5625, 4);
  });
  it("letterboxes wide and pillarboxes tall aspects", () => {
    const box = { x: 0, y: 0, w: 320, h: 180 };
    const scope = fitAspect(box, 2.39);
    expect(scope.w).toBe(320);
    expect(scope.h).toBeCloseTo(320 / 2.39, 6);
    expect(scope.y).toBeCloseTo((180 - 320 / 2.39) / 2, 6);
    const vertical = fitAspect(box, 9 / 16);
    expect(vertical.h).toBe(180);
    expect(vertical.w).toBeCloseTo(101.25, 6);
    expect(vertical.x).toBeCloseTo((320 - 101.25) / 2, 6);
  });
  it("safe areas are centred insets", () => {
    expect(safeArea({ x: 10, y: 10, w: 100, h: 50 }, 0.9)).toEqual({ x: 15, y: 12.5, w: 90, h: 45 });
  });
  it("aspect chip cycles through every aspect", () => {
    expect(nextAspect("16:9")).toBe("2.39");
    expect(nextAspect("1:1")).toBe("16:9");
  });
});

import { ShotFrameElement } from "./model";

describe("shot numbering", () => {
  it("continues after the highest number on the board", () => {
    const h = new ShotFrameElement();
    const el = (n: string) => ({ type: "shot-frame", content: { number: n } }) as never;
    expect(h.initialContent([])).toEqual({ number: "1" });
    expect(h.initialContent([el("1"), el("4"), el("2b")])).toEqual({ number: "5" });
  });
});
