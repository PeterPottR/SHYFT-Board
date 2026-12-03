export interface Tile {
  id: string;
  label: string;
  colors: string[];
}

/** Band heights (%) for a tile: the first three colours stacked 60/30/10, renormalised when there are fewer. */
export function bandHeights(count: number): number[] {
  const w = [60, 30, 10].slice(0, Math.max(0, Math.min(3, count)));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((v) => (v / sum) * 100);
}

/** Tile widths (%) across the strip; equal shares that always sum to 100. */
export const tileWidths = (count: number): number[] => Array.from({ length: count }, () => 100 / count);

/** Moves tile `i` by `dir` (−1 left, +1 right); returns the same array when it cannot move. */
export function moveTile<T>(tiles: readonly T[], i: number, dir: -1 | 1): readonly T[] {
  const j = i + dir;
  if (i < 0 || j < 0 || i >= tiles.length || j >= tiles.length) return tiles;
  const next = [...tiles];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Ids of image elements in reading order (left to right, then top to bottom). */
export function imagesInOrder(els: readonly { id: string; type: string; x: number; y: number }[]): string[] {
  return els
    .filter((e) => e.type === "image")
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((e) => e.id);
}

export const newTileId = () => `tile_${Math.random().toString(36).slice(2, 10)}`;
