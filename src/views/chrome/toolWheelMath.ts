/** Tool wheel geometry. Slot 0 sits straight up; slots run clockwise. */
export const DEAD_ZONE = 22;
export const INNER_R = 92;
export const OUTER_R = 172;
/** Past this distance the pointer aims at the outer (film) ring. */
export const RING_SPLIT = 134;

export type Slot = { ring: 0 | 1; index: number };

/** The slot a pointer offset aims at, or null inside the dead zone (marking-menu style: direction picks, distance picks the ring). */
export function pickSlot(dx: number, dy: number, inner: number, outer: number): Slot | null {
  const d = Math.hypot(dx, dy);
  if (d < DEAD_ZONE || inner + outer === 0) return null;
  const ring: 0 | 1 = (outer > 0 && d > RING_SPLIT) || inner === 0 ? 1 : 0;
  const n = ring ? outer : inner;
  const a = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
  return { ring, index: Math.round(a / ((2 * Math.PI) / n)) % n };
}

/** Offset of slot i of n on a ring of radius r. */
export function slotOffset(i: number, n: number, r: number): { x: number; y: number } {
  const a = (i / n) * 2 * Math.PI;
  return { x: Math.round(Math.sin(a) * r), y: Math.round(-Math.cos(a) * r) };
}
