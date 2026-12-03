import { union, type Rect } from "@/canvas/geometry";
import type { ElementRecord } from "@/core/board/records";

/**
 * Reading order for board regions: rows by y (a new row starts when an item's top is more than half the
 * median height below the row's first item), then left to right. Duplicates Track A's helper; consolidate after merge.
 */
export function readingOrder<T extends Rect>(items: readonly T[]): T[] {
  if (items.length < 2) return [...items];
  const hs = items.map((r) => r.h).sort((a, b) => a - b);
  const tolerance = hs[Math.floor(hs.length / 2)] / 2;
  const byY = [...items].sort((a, b) => a.y - b.y);
  const rows: T[][] = [];
  for (const r of byY) {
    const row = rows.at(-1);
    if (row && r.y - row[0].y <= tolerance) row.push(r);
    else rows.push([r]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

export interface Slide {
  id: string;
  title: string;
  rect: Rect;
}

/**
 * The heading plus every top-level card that sits below it and overlaps it horizontally, up to the next
 * heading in that column.
 */
export function headingClusters(
  els: readonly ElementRecord[],
  textOf: (el: ElementRecord) => string,
): Slide[] {
  const top = els.filter((e) => !e.parentId);
  const headings = top.filter((e) => e.type === "heading");
  const members = new Map(headings.map((h) => [h.id, [h as Rect]]));
  for (const e of top) {
    if (e.type === "heading") continue;
    const owner = headings
      .filter((h) => h.y <= e.y && h.x < e.x + e.w && e.x < h.x + h.w)
      .sort((a, b) => b.y - a.y)[0];
    if (owner) members.get(owner.id)!.push(e);
  }
  return readingOrder(headings).map((h) => ({ id: h.id, title: textOf(h), rect: union(members.get(h.id)!)! }));
}

/** Presenter slides: top-level sections; else heading clusters; else one slide showing everything. */
export function buildSlides(els: readonly ElementRecord[], textOf: (el: ElementRecord) => string): Slide[] {
  const sections = readingOrder(els.filter((e) => e.type === "section" && !e.parentId));
  if (sections.length) return sections.map((s) => ({ id: s.id, title: textOf(s), rect: s }));
  const clusters = headingClusters(els, textOf);
  if (clusters.length) return clusters;
  const all = union(els);
  return all ? [{ id: "all", title: "Board", rect: all }] : [];
}
