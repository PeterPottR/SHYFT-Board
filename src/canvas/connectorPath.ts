import type { ConnectorSide } from "@/core/board/records";
import { center, type Point, type Rect } from "./geometry";

export interface ConnectorGeometry {
  d: string;
  from: Point;
  to: Point;
  mid: Point;
  /** Direction at the end point, for the arrow head (radians). */
  angle: number;
}

type Side = ConnectorSide;

function anchor(r: Rect, side: Side): Point {
  switch (side) {
    case "left":
      return { x: r.x, y: r.y + r.h / 2 };
    case "right":
      return { x: r.x + r.w, y: r.y + r.h / 2 };
    case "top":
      return { x: r.x + r.w / 2, y: r.y };
    case "bottom":
      return { x: r.x + r.w / 2, y: r.y + r.h };
  }
}

const normal: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

/** Side of `r` nearest to `p` (by distance to each edge's midpoint line). */
export function nearestSide(r: Rect, p: Point): Side {
  const d: [Side, number][] = [
    ["left", Math.abs(p.x - r.x)],
    ["right", Math.abs(p.x - (r.x + r.w))],
    ["top", Math.abs(p.y - r.y)],
    ["bottom", Math.abs(p.y - (r.y + r.h))],
  ];
  return d.reduce((best, x) => (x[1] < best[1] ? x : best))[0];
}

/**
 * Builds a smooth cubic bezier (or a straight line) between two rects. Fixed sides (where the user drew from and
 * dropped on) are kept; a missing side falls back to the facing side.
 */
export function connectorGeometry(
  a: Rect,
  b: Rect | Point,
  curved: boolean,
  sides: { from?: Side; to?: Side } = {},
): ConnectorGeometry {
  const ca = center(a);
  const isRect = "w" in b;
  const cb = isRect ? center(b) : b;
  const dx = cb.x - ca.x;
  const dy = cb.y - ca.y;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  const sa: Side = sides.from ?? (horizontal ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top");
  const sb: Side = sides.to ?? (horizontal ? (dx > 0 ? "left" : "right") : dy > 0 ? "top" : "bottom");
  const from = anchor(a, sa);
  const to = isRect ? anchor(b, sb) : b;
  const dist = Math.hypot(to.x - from.x, to.y - from.y);

  if (!curved) {
    return {
      d: `M${from.x},${from.y} L${to.x},${to.y}`,
      from,
      to,
      mid: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
      angle: Math.atan2(to.y - from.y, to.x - from.x),
    };
  }
  const k = Math.max(40, dist * 0.4);
  const c1 = { x: from.x + normal[sa].x * k, y: from.y + normal[sa].y * k };
  const c2 = isRect
    ? { x: to.x + normal[sb].x * k, y: to.y + normal[sb].y * k }
    : { x: to.x - normal[sa].x * k * 0.3, y: to.y - normal[sa].y * k * 0.3 };
  const mid = {
    x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x,
    y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y,
  };
  return {
    d: `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}`,
    from,
    to,
    mid,
    angle: Math.atan2(to.y - c2.y, to.x - c2.x),
  };
}
