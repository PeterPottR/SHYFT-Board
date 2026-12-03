import { describe, expect, it } from "vitest";
import { fitPadding, initialCamera, readingOrder } from "./initialView";

const desktop = { w: 1440, h: 900 };
const phone = { w: 390, h: 844 };

describe("initialCamera", () => {
  it("returns null for an empty board", () => {
    expect(initialCamera(desktop, [])).toBeNull();
  });

  it("never zooms past 100 % on a small board", () => {
    const cam = initialCamera(desktop, [{ x: 0, y: 0, w: 200, h: 100 }])!;
    expect(cam.zoom).toBeLessThanOrEqual(1);
    // Centred horizontally.
    expect(cam.x + 100 * cam.zoom).toBeCloseTo(720);
  });

  it("opens a wide board on its first section, readable, with the section's top-left on screen", () => {
    const sections = [
      { x: 1060, y: 160, w: 1000, h: 800 },
      { x: 0, y: 160, w: 1000, h: 690 },
      { x: 2840, y: 160, w: 760, h: 470 },
    ];
    const rects = [{ x: 0, y: 0, w: 3600, h: 1400 }, ...sections];
    for (const vp of [desktop, phone]) {
      const cam = initialCamera(vp, rects, sections)!;
      expect(cam.zoom).toBeGreaterThanOrEqual(0.5);
      expect(cam.zoom).toBeLessThanOrEqual(1);
      const left = 0 * cam.zoom + cam.x;
      const top = 160 * cam.zoom + cam.y;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThan(vp.w / 2);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(vp.h / 2);
    }
  });

  it("keeps a board title just above the first section in frame (wide desktop clamps zoom at 100 %)", () => {
    const section = { x: 0, y: 160, w: 1000, h: 690 };
    const title = { x: 0, y: 0, w: 1400, h: 64 };
    const far = { x: 0, y: -900, w: 1400, h: 64 };
    const rects = [{ x: 0, y: -900, w: 3600, h: 2400 }, section, title, far];
    for (const vp of [desktop, { w: 1920, h: 1080 }, phone]) {
      const cam = initialCamera(vp, rects, [section], [title, far])!;
      expect(cam.y).toBeGreaterThanOrEqual(0); // title top on screen
      expect(-900 * cam.zoom + cam.y).toBeLessThan(0); // the far heading is not pulled in
    }
  });

  it("falls back to the first heading, then to 60 % at the top-left", () => {
    const rects = [
      { x: 0, y: 0, w: 6000, h: 4000 },
      { x: 100, y: 100, w: 800, h: 60 },
    ];
    const byHeading = initialCamera(desktop, rects, [], [{ x: 100, y: 100, w: 800, h: 60 }])!;
    expect(byHeading.zoom).toBeGreaterThanOrEqual(0.5);
    const last = initialCamera(desktop, rects)!;
    expect(last.zoom).toBe(0.6);
    expect(last.x).toBeCloseTo(fitPadding(desktop));
  });
});

describe("readingOrder", () => {
  it("returns a jittered 2×2 grid in row-major order", () => {
    const a = { id: "a", x: 0, y: 10, w: 400, h: 300 };
    const b = { id: "b", x: 500, y: 0, w: 400, h: 300 };
    const c = { id: "c", x: 10, y: 420, w: 400, h: 300 };
    const d = { id: "d", x: 520, y: 400, w: 400, h: 300 };
    expect(readingOrder([d, c, b, a]).map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("fitPadding", () => {
  it("is tight on phones and capped on desktops", () => {
    expect(fitPadding(phone)).toBeCloseTo(23.4);
    expect(fitPadding({ w: 4000, h: 3000 })).toBe(112);
    expect(fitPadding({ w: 200, h: 100 })).toBe(16);
  });
});
