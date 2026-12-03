import type { CameraState } from "./camera";
import { clamp, union, type Rect } from "./geometry";

/** Space kept clear at the bottom for the element toolbar. */
export const TOOLBAR_CLEARANCE = 88;
/** World px above the first section within which a heading counts as its title. */
const TITLE_REACH = 240;
/** Below this zoom the board opens on its first section instead of the whole board. */
export const READABLE_ZOOM = 0.5;

export interface Viewport {
  w: number;
  h: number;
}

/** Responsive fit padding: tight on phones, roomy on desktops. */
export const fitPadding = ({ w, h }: Viewport) => clamp(0.06 * Math.min(w, h), 16, 112);

/** Rects in reading order: rows by y (bucketed at half the median height), then left to right. */
export function readingOrder<T extends Rect>(rects: readonly T[]): T[] {
  if (!rects.length) return [];
  const hs = rects.map((r) => r.h).sort((a, b) => a - b);
  const bucket = Math.max(1, hs[Math.floor(hs.length / 2)] / 2);
  const row = (r: Rect) => Math.round(r.y / bucket);
  return [...rects].sort((a, b) => row(a) - row(b) || a.x - b.x);
}

/**
 * Camera that frames `rect` above the toolbar. When the zoom is clamped up (the rect is too big to fit),
 * the rect's top-left is pinned instead of its centre, so its title stays on screen.
 */
export function fitCamera(vp: Viewport, rect: Rect, minZoom: number, maxZoom: number): CameraState {
  const pad = fitPadding(vp);
  const aw = vp.w - pad * 2;
  const ah = vp.h - pad * 2 - TOOLBAR_CLEARANCE;
  const fit = Math.min(aw / Math.max(rect.w, 1), ah / Math.max(rect.h, 1));
  const zoom = clamp(fit, minZoom, maxZoom);
  const x = zoom * rect.w > aw ? pad - rect.x * zoom : pad + aw / 2 - (rect.x + rect.w / 2) * zoom;
  const y = zoom * rect.h > ah ? pad - rect.y * zoom : pad + ah / 2 - (rect.y + rect.h / 2) * zoom;
  return { zoom, x, y };
}

/**
 * Where a board opens when no camera is saved: the whole board if it is readable, otherwise the first
 * top-level section, otherwise the first heading and what sits under it, otherwise 60 % at the top-left.
 * Returns null for an empty board.
 */
export function initialCamera(
  vp: Viewport,
  rects: readonly Rect[],
  sections: readonly Rect[] = [],
  headings: readonly Rect[] = [],
): CameraState | null {
  const all = union(rects);
  if (!all) return null;
  const whole = fitCamera(vp, all, 0, 1);
  if (whole.zoom >= READABLE_ZOOM) return whole;

  const [section] = readingOrder(sections);
  if (section) {
    // A board title sitting just above the first section opens with it (its own width is ignored: titles are wide boxes).
    const above = headings.filter(
      (h) => h.y + h.h <= section.y && h.y + h.h >= section.y - TITLE_REACH && h.x < section.x + section.w && h.x + h.w > section.x,
    );
    const top = Math.min(section.y, ...above.map((h) => h.y));
    return fitCamera(vp, { x: section.x, y: top, w: section.w, h: section.y + section.h - top }, READABLE_ZOOM, 1);
  }

  const order = readingOrder(headings);
  const heading = order[0];
  if (heading) {
    const overlaps = (r: Rect) => r.x < heading.x + heading.w && r.x + r.w > heading.x;
    const next = order.find((o) => o !== heading && o.y > heading.y && overlaps(o));
    const under = rects.filter((r) => overlaps(r) && r.y >= heading.y && (!next || r.y < next.y));
    return fitCamera(vp, union([heading, ...under])!, READABLE_ZOOM, 1);
  }

  const pad = fitPadding(vp);
  return { zoom: 0.6, x: pad - all.x * 0.6, y: pad - all.y * 0.6 };
}
