/** RGB colour as a #rrggbb string. */
const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** "Redmean" weighted RGB distance: cheap and much closer to perceived difference than plain RGB. */
function distance(a: readonly number[], b: readonly number[]) {
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/**
 * Dominant, visually distinct colours of an RGBA pixel buffer (most common first).
 * Pixels go into 5-bit-per-channel buckets; buckets are picked by count, skipping any too close to one
 * already picked, and the distance bar is lowered until `count` colours are found (or buckets run out).
 */
export function extractPalette(px: Uint8ClampedArray, count = 5): string[] {
  const n = new Uint32Array(32768);
  const sum = new Float64Array(32768 * 3);
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue; // near-transparent
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
    n[k]++;
    sum[k * 3] += px[i];
    sum[k * 3 + 1] += px[i + 1];
    sum[k * 3 + 2] += px[i + 2];
  }
  const buckets: { c: number[]; n: number }[] = [];
  for (let k = 0; k < n.length; k++) {
    if (n[k]) buckets.push({ c: [sum[k * 3] / n[k], sum[k * 3 + 1] / n[k], sum[k * 3 + 2] / n[k]], n: n[k] });
  }
  buckets.sort((a, b) => b.n - a.n);
  const picked: number[][] = [];
  for (const min of [150, 90, 45, 15, 0]) {
    for (const b of buckets) {
      if (picked.length >= count) break;
      if (picked.every((p) => p !== b.c && distance(p, b.c) > min)) picked.push(b.c);
    }
    if (picked.length >= count) break;
  }
  return picked.map((c) => toHex(c[0], c[1], c[2]));
}
