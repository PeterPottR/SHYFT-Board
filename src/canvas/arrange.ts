import { union, type Rect } from "./geometry";

export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export interface Placed extends Rect {
  id: string;
}

export interface Move {
  id: string;
  x: number;
  y: number;
}

/** Aligns rects to the selection bounds. */
export function align(items: readonly Placed[], how: Align): Move[] {
  const b = union(items);
  if (!b) return [];
  return items.map((r) => {
    switch (how) {
      case "left":
        return { id: r.id, x: b.x, y: r.y };
      case "hcenter":
        return { id: r.id, x: b.x + (b.w - r.w) / 2, y: r.y };
      case "right":
        return { id: r.id, x: b.x + b.w - r.w, y: r.y };
      case "top":
        return { id: r.id, x: r.x, y: b.y };
      case "vcenter":
        return { id: r.id, x: r.x, y: b.y + (b.h - r.h) / 2 };
      case "bottom":
        return { id: r.id, x: r.x, y: b.y + b.h - r.h };
    }
  });
}

/** Equal gaps between items along an axis, keeping the outermost items in place. */
export function distribute(items: readonly Placed[], axis: "x" | "y"): Move[] {
  if (items.length < 3) return items.map(({ id, x, y }) => ({ id, x, y }));
  const size = axis === "x" ? "w" : "h";
  const sorted = [...items].sort((a, b) => a[axis] - b[axis]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const total = sorted.reduce((s, r) => s + r[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - total) / (sorted.length - 1);
  let cursor = first[axis];
  return sorted.map((r) => {
    const m = axis === "x" ? { id: r.id, x: cursor, y: r.y } : { id: r.id, x: r.x, y: cursor };
    cursor += r[size] + gap;
    return m;
  });
}

/** Tidies items into a grid in reading order, starting at the selection's top-left. */
export function tidyGrid(items: readonly Placed[], gap = 24): Move[] {
  const b = union(items);
  if (!b) return [];
  const cols = Math.max(1, Math.round(Math.sqrt(items.length)));
  const sorted = [...items].sort((a, c) => (Math.abs(a.y - c.y) > 40 ? a.y - c.y : a.x - c.x));
  const colW = Math.max(...items.map((r) => r.w));
  const moves: Move[] = [];
  let rowY = b.y;
  for (let i = 0; i < sorted.length; i += cols) {
    const row = sorted.slice(i, i + cols);
    row.forEach((r, j) => moves.push({ id: r.id, x: b.x + j * (colW + gap), y: rowY }));
    rowY += Math.max(...row.map((r) => r.h)) + gap;
  }
  return moves;
}
