import type { Point, Rect } from "@/canvas/geometry";

/** Index of the slide under `p` (smallest one if nested), else the closest by edge distance; -1 if none. */
export function nearestSlide(rects: readonly Rect[], p: Point): number {
  let best = -1;
  let bestScore = Infinity;
  rects.forEach((r, i) => {
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
    // Inside: rank by area (innermost wins); outside: always after every containing rect.
    const score = dx || dy ? 1e15 + Math.hypot(dx, dy) : r.w * r.h;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Zoom as a full-frame lens equivalent: 100 % reads as a 50 mm "normal" lens. */
export const lensMm = (zoom: number) => Math.max(1, Math.round(50 * zoom));

/** "02 · Set pieces" → "Set pieces" (the slate prints its own scene number). */
export const stripNumber = (title: string) => title.replace(/^\s*\d+\s*[·.:\-–—]\s*/, "").trim() || title;

export const pad2 = (n: number) => String(n).padStart(2, "0");
