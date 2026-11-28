import { describe, expect, it } from "vitest";
import { snapResize } from "./snapping";

const neighbour = { x: 400, y: 100, w: 300, h: 400 }; // an image to the right

describe("snapResize", () => {
  it("aligns the bottom edge with the card beside it, keeping the image ratio", () => {
    const r = snapResize({ x: 0, y: 100, w: 302, h: 397 }, [neighbour], 6, 302 / 397);
    expect(r.h).toBeCloseTo(400);
    expect(r.w / r.h).toBeCloseTo(302 / 397);
    expect(r.guides.some((g) => g.axis === "y" && Math.abs(g.at - 500) < 0.01)).toBe(true);
  });
  it("matches height even when tops differ", () => {
    const r = snapResize({ x: 0, y: 0, w: 200, h: 404 }, [neighbour], 6, null);
    expect(r.h).toBe(400);
    expect(r.w).toBe(200);
  });
  it("leaves the size alone outside the threshold", () => {
    const r = snapResize({ x: 0, y: 100, w: 200, h: 350 }, [neighbour], 6, 200 / 350);
    expect(r).toEqual({ w: 200, h: 350, guides: [] });
  });
});
