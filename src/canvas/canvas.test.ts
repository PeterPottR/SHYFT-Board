import { describe, expect, it } from "vitest";
import { align, distribute, tidyGrid } from "./arrange";
import { Camera } from "./camera";
import { SpatialIndex } from "./spatialIndex";
import { snapRect } from "./snapping";

describe("Camera", () => {
  it("keeps the point under the cursor fixed while zooming", () => {
    const cam = new Camera(() => 0);
    cam.setViewport(1000, 800);
    cam.set({ x: 100, y: 50, zoom: 1 });
    const cursor = { x: 400, y: 300 };
    const before = cam.screenToWorld(cursor);
    cam.zoomAt(cursor, 2.5);
    const after = cam.screenToWorld(cursor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(cam.value.zoom).toBe(2.5);
  });

  it("clamps zoom and frames rects", () => {
    const cam = new Camera(() => 0);
    cam.setViewport(1000, 800);
    cam.zoomAt({ x: 0, y: 0 }, 1000);
    expect(cam.value.zoom).toBe(4);
    const fit = cam.fitRect({ x: 0, y: 0, w: 2000, h: 1000 }, { padding: 0 });
    expect(fit.zoom).toBeCloseTo(0.5);
    cam.set(fit);
    const tl = cam.worldToScreen({ x: 0, y: 0 });
    expect(tl.x).toBeCloseTo(0);
    expect(tl.y).toBeCloseTo(150);
  });
});

describe("SpatialIndex", () => {
  it("queries, updates and deletes across cells", () => {
    const idx = new SpatialIndex(100);
    idx.set("a", { x: 0, y: 0, w: 50, h: 50 });
    idx.set("b", { x: 250, y: 250, w: 300, h: 50 });
    expect([...idx.query({ x: 0, y: 0, w: 60, h: 60 })]).toEqual(["a"]);
    expect([...idx.query({ x: 500, y: 260, w: 10, h: 10 })]).toEqual(["b"]);
    idx.set("a", { x: 1000, y: 1000, w: 10, h: 10 });
    expect(idx.query({ x: 0, y: 0, w: 60, h: 60 }).size).toBe(0);
    idx.delete("b");
    expect(idx.query({ x: 0, y: 0, w: 2000, h: 2000 })).toEqual(new Set(["a"]));
  });
});

describe("snapping", () => {
  it("snaps edges within threshold and reports guides", () => {
    const res = snapRect({ x: 103, y: 500, w: 100, h: 50 }, [{ x: 100, y: 0, w: 200, h: 100 }], 6);
    expect(res.dx).toBe(-3);
    expect(res.dy).toBe(0);
    expect(res.guides[0]).toMatchObject({ axis: "x", at: 100, from: 0, to: 550 });
  });
  it("ignores far rects", () => {
    expect(snapRect({ x: 0, y: 0, w: 10, h: 10 }, [{ x: 500, y: 500, w: 10, h: 10 }], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});

describe("arrange", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 100, h: 40 },
    { id: "b", x: 300, y: 20, w: 50, h: 40 },
    { id: "c", x: 120, y: 90, w: 100, h: 40 },
  ];
  it("aligns", () => {
    expect(align(items, "right").map((m) => m.x)).toEqual([250, 300, 250]);
    expect(align(items, "top").map((m) => m.y)).toEqual([0, 0, 0]);
  });
  it("distributes with equal gaps", () => {
    const moves = distribute(items, "x");
    const byId = Object.fromEntries(moves.map((m) => [m.id, m.x]));
    expect(byId).toEqual({ a: 0, c: 150, b: 300 });
  });
  it("tidies into a grid in reading order", () => {
    const moves = tidyGrid(items, 10);
    expect(moves.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(moves[1]).toMatchObject({ x: 110, y: 0 });
    expect(moves[2]).toMatchObject({ x: 0, y: 50 });
  });
});

describe("connector sides", () => {
  it("nearest side of a rect to a point; fixed sides win over facing sides", async () => {
    const { connectorGeometry, nearestSide } = await import("./connectorPath");
    const r = { x: 0, y: 0, w: 200, h: 100 };
    expect(nearestSide(r, { x: 100, y: 4 })).toBe("top");
    expect(nearestSide(r, { x: 196, y: 50 })).toBe("right");
    expect(nearestSide(r, { x: 100, y: 120 })).toBe("bottom");
    const b = { x: 600, y: 0, w: 200, h: 100 };
    expect(connectorGeometry(r, b, false).from).toEqual({ x: 200, y: 50 }); // auto: facing right side
    const g = connectorGeometry(r, b, false, { from: "bottom", to: "top" });
    expect(g.from).toEqual({ x: 100, y: 100 });
    expect(g.to).toEqual({ x: 700, y: 0 });
  });
});
