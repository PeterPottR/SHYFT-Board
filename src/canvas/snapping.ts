import type { Rect } from "./geometry";

export interface Guide {
  axis: "x" | "y";
  /** World coordinate of the guide line. */
  at: number;
  from: number;
  to: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: Guide[];
}

const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w];
const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h];

/**
 * Snaps a moving rect's edges/centre to nearby rects' edges/centres.
 * `threshold` is in world units (screen px / zoom). Returns the correction and the guides to draw.
 */
export function snapRect(moving: Rect, others: readonly Rect[], threshold: number): SnapResult {
  let bestX: { d: number; at: number } | null = null;
  let bestY: { d: number; at: number } | null = null;

  for (const o of others) {
    for (const mx of xs(moving)) {
      for (const ox of xs(o)) {
        const d = ox - mx;
        if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: ox };
      }
    }
    for (const my of ys(moving)) {
      for (const oy of ys(o)) {
        const d = oy - my;
        if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: oy };
      }
    }
  }

  const dx = bestX?.d ?? 0;
  const dy = bestY?.d ?? 0;
  const snapped = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
  const guides: Guide[] = [];

  if (bestX) {
    const aligned = others.filter((o) => xs(o).some((v) => Math.abs(v - bestX!.at) < 0.5));
    const span = [snapped, ...aligned];
    guides.push({
      axis: "x",
      at: bestX.at,
      from: Math.min(...span.map((r) => r.y)),
      to: Math.max(...span.map((r) => r.y + r.h)),
    });
  }
  if (bestY) {
    const aligned = others.filter((o) => ys(o).some((v) => Math.abs(v - bestY!.at) < 0.5));
    const span = [snapped, ...aligned];
    guides.push({
      axis: "y",
      at: bestY.at,
      from: Math.min(...span.map((r) => r.x)),
      to: Math.max(...span.map((r) => r.x + r.w)),
    });
  }
  return { dx, dy, guides };
}

/** Grid snapping for resize handles and nudges. */
export const snapToGrid = (v: number, grid = 8) => Math.round(v / grid) * grid;
