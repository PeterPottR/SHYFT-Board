/** Pure margin maths: € per creative day against the owner's target and floor (numbers come from the user, never code). */

export interface MarginDays {
  prepro: number;
  shoot: number;
  edit: number;
  travel: number;
}

export interface MarginInput {
  fee: number;
  directCosts: number;
  days: MarginDays;
  targetPerDay: number;
  floorPerDay: number;
}

export type MarginStatus = "unset" | "no-days" | "ok" | "warn" | "bad";

export interface MarginResult {
  totalDays: number;
  /** (fee − direct costs) / creative days; null when there are no days. */
  perDay: number | null;
  status: MarginStatus;
  /** Days that can still be added before the rate drops to the floor (negative = already below it); null without a floor. */
  headroomDays: number | null;
}

export const totalDays = (d: MarginDays) => d.prepro + d.shoot + d.edit + d.travel;

export function margin(m: MarginInput): MarginResult {
  const days = totalDays(m.days);
  const net = m.fee - m.directCosts;
  const perDay = days > 0 ? net / days : null;
  const headroomDays = m.floorPerDay > 0 ? roundDownHalf(net / m.floorPerDay - days) : null;
  let status: MarginStatus;
  if (perDay === null) status = "no-days";
  else if (m.targetPerDay <= 0 && m.floorPerDay <= 0) status = "unset";
  else if (perDay < m.floorPerDay) status = "bad";
  else if (perDay >= m.targetPerDay) status = "ok";
  else status = "warn";
  return { totalDays: days, perDay, status, headroomDays };
}

/** Conservative half-day steps: 1.7 → 1.5 spare days, −0.2 → −0.5 (already over). */
const roundDownHalf = (x: number) => Math.floor(x * 2 + 1e-9) / 2;

export function headroomLabel(h: number | null): string | null {
  if (h === null) return null;
  if (h >= 0) return `+${fmtDays(h)} ${h === 1 ? "day" : "days"} before floor`;
  return `${fmtDays(-h)} ${h === -1 ? "day" : "days"} over floor`;
}

const fmtDays = (d: number) => (Number.isInteger(d) ? String(d) : d.toFixed(1));
