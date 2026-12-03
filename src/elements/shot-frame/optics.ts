/** Pure framing maths for the shot-frame card: field of view, letterboxing, crop guides, safe areas. */

/** Sensor width in mm (horizontal FOV is what a director reads off a frame). */
export const SENSOR_WIDTH_MM = { FF: 36, S35: 24.89 } as const;
export type Sensor = keyof typeof SENSOR_WIDTH_MM;

/** Horizontal field of view in degrees: 2·atan(W / 2f). */
export function hfov(lensMm: number, sensor: Sensor): number {
  return (2 * Math.atan(SENSOR_WIDTH_MM[sensor] / (2 * lensMm)) * 180) / Math.PI;
}

export const ASPECTS = ["16:9", "2.39", "1.85", "4:5", "9:16", "1:1"] as const;
export type Aspect = (typeof ASPECTS)[number];
export const GUIDES = ["16:9", "9:16", "4:5", "1:1"] as const;

/** Width / height of an aspect label ("16:9" or a bare ratio like "2.39"). */
export function ratioOf(aspect: string): number {
  const [a, b] = aspect.split(":").map(Number);
  return b ? a / b : a;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Largest rect of `ratio` centred inside the box (letterbox or pillarbox). */
export function fitAspect(box: Rect, ratio: number): Rect {
  const w = Math.min(box.w, box.h * ratio);
  const h = w / ratio;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Centred inset rect covering `fraction` of each side (action safe 93 %, title safe 90 %). */
export function safeArea(frame: Rect, fraction: number): Rect {
  const w = frame.w * fraction;
  const h = frame.h * fraction;
  return { x: frame.x + (frame.w - w) / 2, y: frame.y + (frame.h - h) / 2, w, h };
}

export const nextAspect = (a: Aspect): Aspect => ASPECTS[(ASPECTS.indexOf(a) + 1) % ASPECTS.length];
