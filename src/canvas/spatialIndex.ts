import type { Rect } from "./geometry";

/**
 * Uniform-grid spatial index for viewport culling and hit queries. Cards are similar in size,
 * so a grid beats a tree here: O(1) updates, O(cells) queries.
 */
export class SpatialIndex {
  private readonly cells = new Map<string, Set<string>>();
  private readonly items = new Map<string, { rect: Rect; keys: string[] }>();

  constructor(private readonly cellSize = 512) {}

  get size(): number {
    return this.items.size;
  }

  set(id: string, rect: Rect): void {
    const prev = this.items.get(id);
    if (prev && sameRect(prev.rect, rect)) return;
    if (prev) this.removeKeys(id, prev.keys);
    const keys = this.keysFor(rect);
    for (const k of keys) {
      let cell = this.cells.get(k);
      if (!cell) this.cells.set(k, (cell = new Set()));
      cell.add(id);
    }
    this.items.set(id, { rect: { ...rect }, keys });
  }

  delete(id: string): void {
    const prev = this.items.get(id);
    if (!prev) return;
    this.removeKeys(id, prev.keys);
    this.items.delete(id);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  ids(): IterableIterator<string> {
    return this.items.keys();
  }

  /** Ids whose rect intersects `area`. */
  query(area: Rect): Set<string> {
    const out = new Set<string>();
    for (const k of this.keysFor(area)) {
      const cell = this.cells.get(k);
      if (!cell) continue;
      for (const id of cell) {
        if (out.has(id)) continue;
        const r = this.items.get(id)!.rect;
        if (r.x < area.x + area.w && r.x + r.w > area.x && r.y < area.y + area.h && r.y + r.h > area.y) out.add(id);
      }
    }
    return out;
  }

  private keysFor(r: Rect): string[] {
    const s = this.cellSize;
    const x0 = Math.floor(r.x / s);
    const y0 = Math.floor(r.y / s);
    const x1 = Math.floor((r.x + Math.max(r.w, 0)) / s);
    const y1 = Math.floor((r.y + Math.max(r.h, 0)) / s);
    const keys: string[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push(`${x}:${y}`);
    return keys;
  }

  private removeKeys(id: string, keys: string[]): void {
    for (const k of keys) {
      const cell = this.cells.get(k);
      cell?.delete(id);
      if (cell?.size === 0) this.cells.delete(k);
    }
  }
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}
