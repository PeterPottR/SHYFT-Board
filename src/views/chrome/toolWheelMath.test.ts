import { describe, expect, it } from "vitest";
import { DEAD_ZONE, INNER_R, OUTER_R, pickSlot, slotOffset } from "./toolWheelMath";

describe("tool wheel", () => {
  it("ignores the dead zone", () => {
    expect(pickSlot(DEAD_ZONE - 1, 0, 8, 4)).toBeNull();
  });
  it("picks by direction on the inner ring, clockwise from up", () => {
    expect(pickSlot(0, -60, 8, 4)).toEqual({ ring: 0, index: 0 });
    expect(pickSlot(60, 0, 8, 4)).toEqual({ ring: 0, index: 2 });
    expect(pickSlot(0, 60, 8, 4)).toEqual({ ring: 0, index: 4 });
    expect(pickSlot(-60, -1, 8, 4)).toEqual({ ring: 0, index: 6 });
    expect(pickSlot(-30, -60, 8, 4)).toEqual({ ring: 0, index: 7 }); // up-left wraps to the last slot
  });
  it("reaches the outer ring by distance, and only when it has slots", () => {
    expect(pickSlot(OUTER_R, 0, 8, 4)).toEqual({ ring: 1, index: 1 });
    expect(pickSlot(OUTER_R, 0, 8, 0)).toEqual({ ring: 0, index: 2 });
  });
  it("places every slot on its ring and the pick round-trips", () => {
    for (let i = 0; i < 9; i++) {
      const o = slotOffset(i, 9, INNER_R);
      expect(Math.abs(Math.hypot(o.x, o.y) - INNER_R)).toBeLessThan(1);
      expect(pickSlot(o.x, o.y, 9, 5)).toEqual({ ring: 0, index: i });
    }
  });
});
