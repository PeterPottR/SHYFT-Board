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

export interface ResizeSnap {
  w: number;
  h: number;
  guides: Guide[];
}

/**
 * Snaps a bottom-right resize (top-left fixed at `rect.x/y`) to neighbours: the right / bottom edge lands on
 * another card's edge, or the size matches another card (same height as the image beside it, same width as
 * the one above). Aspect-locked cards (images) snap on the closer axis and keep their ratio.
 */
export function snapResize(rect: Rect, others: readonly Rect[], threshold: number, aspect: number | null): ResizeSnap {
  type Hit = { d: number; at: number; source: Rect };
  let bestX: Hit | null = null;
  let bestY: Hit | null = null;
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  for (const o of others) {
    for (const at of [o.x, o.x + o.w, rect.x + o.w]) {
      const d = at - right;
      if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at, source: o };
    }
    for (const at of [o.y, o.y + o.h, rect.y + o.h]) {
      const d = at - bottom;
      if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at, source: o };
    }
  }
  if (aspect) {
    // One axis drives the other. Height wins: side-by-side images lining up is the common case.
    if (bestX && bestY) bestX = null;
  }
  let w = rect.w + (bestX?.d ?? 0);
  let h = rect.h + (bestY?.d ?? 0);
  if (aspect) {
    if (bestX) h = w / aspect;
    else if (bestY) w = h * aspect;
  }
  const guides: Guide[] = [];
  if (bestY) {
    const s = bestY.source;
    guides.push({ axis: "y", at: rect.y + h, from: Math.min(rect.x, s.x), to: Math.max(rect.x + w, s.x + s.w) });
    if (Math.abs(rect.y + h - (s.y + s.h)) > 0.5) guides.push({ axis: "y", at: s.y + s.h, from: s.x, to: s.x + s.w }); // size match: mark the source's edge too
  }
  if (bestX) {
    const s = bestX.source;
    guides.push({ axis: "x", at: rect.x + w, from: Math.min(rect.y, s.y), to: Math.max(rect.y + h, s.y + s.h) });
    if (Math.abs(rect.x + w - (s.x + s.w)) > 0.5) guides.push({ axis: "x", at: s.x + s.w, from: s.y, to: s.y + s.h });
  }
  return { w, h, guides };
}
